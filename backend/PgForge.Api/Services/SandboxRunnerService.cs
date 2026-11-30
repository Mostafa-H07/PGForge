using System.Data;
using System.Globalization;
using Npgsql;
using PgForge.Api.Models;

namespace PgForge.Api.Services;

public sealed class SandboxRunnerService : IAsyncDisposable
{
    private const int MaxRows = 1_000;
    private const int MaxCellLength = 2_000;
    private const string TimeLimitMessage = "Query exceeded the time limit (2s).";
    private const string UnavailableMessage = "The sandbox database is unavailable.";
    private static readonly TimeSpan HardTimeout = TimeSpan.FromSeconds(4);

    private readonly NpgsqlDataSource _dataSource;
    private readonly ILogger<SandboxRunnerService> _logger;

    public SandboxRunnerService(IConfiguration configuration, ILogger<SandboxRunnerService> logger)
    {
        var connectionString = configuration.GetConnectionString("SandboxDb")
            ?? throw new InvalidOperationException("Connection string 'SandboxDb' is not configured.");
        _dataSource = NpgsqlDataSource.Create(connectionString);
        _logger = logger;
    }

    public ValueTask DisposeAsync() => _dataSource.DisposeAsync();

    /// <summary>Runs one statement in a transaction that is always rolled back.</summary>
    /// <exception cref="SandboxQueryException">The query failed; the message is safe to display.</exception>
    public async Task<QueryResultTable> ExecuteAsync(
        string sql,
        string schemaName,
        string mode,
        CancellationToken cancellationToken = default)
    {
        if (!ProblemCatalogService.SchemaName().IsMatch(schemaName))
        {
            throw new ArgumentException("The schema name is invalid.", nameof(schemaName));
        }

        await using var connection = await OpenAsync(cancellationToken);

        // Enforced on this side of the wire, so the query cannot override it like statement_timeout.
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(HardTimeout);

        try
        {
            await using var transaction = await connection.BeginTransactionAsync(
                IsolationLevel.ReadCommitted, timeout.Token);
            try
            {
                await ConfigureTransactionAsync(connection, transaction, schemaName, mode, timeout.Token);
                return await ReadResultAsync(connection, transaction, sql, timeout.Token);
            }
            finally
            {
                await RollbackAsync(transaction);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            throw Translate(exception, sql);
        }
    }

    public async Task<IReadOnlyList<TableSchemaDto>> GetSchemaMetadataAsync(
        string schemaName,
        CancellationToken cancellationToken = default)
    {
        // pg_catalog rather than information_schema: the constraint views there only list
        // tables the current role owns, and sandbox_runner owns none.
        const string sql = """
            SELECT c.relname,
                   a.attname,
                   format_type(a.atttypid, NULL),
                   NOT a.attnotnull,
                   pg_get_expr(d.adbin, d.adrelid),
                   EXISTS (
                       SELECT 1
                       FROM pg_constraint pk
                       WHERE pk.conrelid = c.oid AND pk.contype = 'p' AND a.attnum = ANY (pk.conkey)
                   ),
                   (
                       SELECT string_agg(target.relname || '.' || target_column.attname, ', ' ORDER BY fk.conname)
                       FROM pg_constraint fk
                       CROSS JOIN LATERAL unnest(fk.conkey, fk.confkey) AS pair(source_att, target_att)
                       JOIN pg_class target ON target.oid = fk.confrelid
                       JOIN pg_attribute target_column
                         ON target_column.attrelid = fk.confrelid AND target_column.attnum = pair.target_att
                       WHERE fk.conrelid = c.oid AND fk.contype = 'f' AND pair.source_att = a.attnum
                   )
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
            LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
            WHERE n.nspname = $1
              AND c.relkind IN ('r', 'p', 'v')
              AND has_table_privilege(c.oid, 'SELECT')
            ORDER BY c.relname, a.attnum
            """;

        await using var connection = await OpenAsync(cancellationToken);
        try
        {
            await using var command = new NpgsqlCommand(sql, connection);
            command.Parameters.Add(new NpgsqlParameter { Value = schemaName });

            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            var tables = new List<TableSchemaDto>();
            while (await reader.ReadAsync(cancellationToken))
            {
                var tableName = reader.GetString(0);
                if (tables.Count == 0 || !string.Equals(tables[^1].TableName, tableName, StringComparison.Ordinal))
                {
                    tables.Add(new TableSchemaDto(tableName, []));
                }

                tables[^1].Columns.Add(new ColumnSchemaDto(
                    reader.GetString(1),
                    reader.GetString(2),
                    reader.GetBoolean(3),
                    reader.IsDBNull(4) ? null : reader.GetString(4),
                    reader.GetBoolean(5),
                    reader.IsDBNull(6) ? null : reader.GetString(6)));
            }

            return tables;
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            throw Unavailable(exception);
        }
    }

    /// <summary>Returns the first rows of a table that the caller has already checked exists.</summary>
    public Task<QueryResultTable> PreviewTableAsync(
        string schemaName,
        string tableName,
        int limit,
        CancellationToken cancellationToken = default)
    {
        var sql = string.Create(
            CultureInfo.InvariantCulture,
            $"SELECT * FROM {QuoteIdentifier(schemaName)}.{QuoteIdentifier(tableName)} LIMIT {limit}");
        return ExecuteAsync(sql, schemaName, ProblemModes.Select, cancellationToken);
    }

    private async Task<NpgsqlConnection> OpenAsync(CancellationToken cancellationToken)
    {
        try
        {
            return await _dataSource.OpenConnectionAsync(cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            throw Unavailable(exception);
        }
    }

    private static async Task ConfigureTransactionAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        string schemaName,
        string mode,
        CancellationToken cancellationToken)
    {
        await using var setup = new NpgsqlBatch(connection, transaction);
        if (mode == ProblemModes.Select)
        {
            setup.BatchCommands.Add(new NpgsqlBatchCommand("SET TRANSACTION READ ONLY"));
        }

        setup.BatchCommands.Add(new NpgsqlBatchCommand(
            $"SET LOCAL search_path TO {QuoteIdentifier(schemaName)}, public"));
        setup.BatchCommands.Add(new NpgsqlBatchCommand("SET LOCAL statement_timeout = '2000ms'"));
        await setup.ExecuteNonQueryAsync(cancellationToken);
    }

    private async Task<QueryResultTable> ReadResultAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        string sql,
        CancellationToken cancellationToken)
    {
        await using var command = new NpgsqlCommand(sql, connection, transaction)
        {
            CommandTimeout = (int)HardTimeout.TotalSeconds + 1,

            // PostgreSQL's own text output handles every type (arrays, intervals, huge numerics).
            AllResultTypesAreUnknown = true,
        };

        var reader = await command.ExecuteReaderAsync(CommandBehavior.SequentialAccess, cancellationToken);
        var truncated = false;
        try
        {
            var columns = Enumerable.Range(0, reader.FieldCount).Select(reader.GetName).ToList();
            var types = Enumerable.Range(0, reader.FieldCount).Select(reader.GetDataTypeName).ToList();
            var rows = new List<List<string?>>();
            var buffer = new char[MaxCellLength + 1];

            while (await reader.ReadAsync(cancellationToken))
            {
                if (rows.Count == MaxRows)
                {
                    truncated = true;
                    break;
                }

                var row = new List<string?>(columns.Count);
                for (var index = 0; index < columns.Count; index++)
                {
                    row.Add(await ReadCellAsync(reader, index, types[index], buffer, cancellationToken));
                }

                rows.Add(row);
            }

            return new QueryResultTable(columns, types, rows, truncated);
        }
        finally
        {
            if (truncated)
            {
                // Otherwise disposing the reader would drain every remaining row.
                command.Cancel();
            }

            try
            {
                await reader.DisposeAsync();
            }
            catch (Exception exception) when (truncated)
            {
                _logger.LogDebug(exception, "Ignoring the error caused by cancelling a truncated query.");
            }
        }
    }

    private static async Task<string?> ReadCellAsync(
        NpgsqlDataReader reader,
        int index,
        string typeName,
        char[] buffer,
        CancellationToken cancellationToken)
    {
        if (await reader.IsDBNullAsync(index, cancellationToken))
        {
            return null;
        }

        using var text = await reader.GetTextReaderAsync(index, cancellationToken);
        var length = await text.ReadBlockAsync(buffer.AsMemory(), cancellationToken);
        return length > MaxCellLength
            ? string.Concat(buffer.AsSpan(0, MaxCellLength), "…")
            : FormatValue(new string(buffer, 0, length), typeName);
    }

    private static string FormatValue(string text, string typeName)
    {
        if (typeName == "boolean")
        {
            return text == "t" ? "true" : "false";
        }

        // Drop the scale padding of numeric results, e.g. 41.5000000000000000.
        var isNumeric = typeName.StartsWith("numeric", StringComparison.Ordinal)
            && !typeName.EndsWith("[]", StringComparison.Ordinal);
        return isNumeric && text.Contains('.') ? text.TrimEnd('0').TrimEnd('.') : text;
    }

    private async Task RollbackAsync(NpgsqlTransaction transaction)
    {
        try
        {
            await transaction.RollbackAsync(CancellationToken.None);
        }
        catch (Exception exception)
        {
            // The connection broke or timed out; closing it discards the transaction anyway.
            _logger.LogDebug(exception, "Rolling back the sandbox transaction failed.");
        }
    }

    private SandboxQueryException Translate(Exception exception, string sql)
    {
        switch (exception)
        {
            case SandboxQueryException known:
                return known;

            case PostgresException { SqlState: PostgresErrorCodes.QueryCanceled }:
            case OperationCanceledException:
            case NpgsqlException { InnerException: TimeoutException }:
                return new SandboxQueryException(SandboxFailure.Timeout, TimeLimitMessage, innerException: exception);

            // Class 57P: the server is starting up or shutting down. 25P03: it dropped an idle session.
            case PostgresException postgres
                when !postgres.SqlState.StartsWith("57P", StringComparison.Ordinal) && postgres.SqlState != "25P03":
                var message = $"{postgres.SqlState}: {postgres.MessageText}";
                if (!string.IsNullOrWhiteSpace(postgres.Hint))
                {
                    message += $"\nHint: {postgres.Hint}";
                }

                return new SandboxQueryException(
                    SandboxFailure.Query, message, ToUtf16Position(sql, postgres.Position), exception);

            default:
                return Unavailable(exception);
        }
    }

    private SandboxQueryException Unavailable(Exception exception)
    {
        _logger.LogError(exception, "The sandbox database is unavailable.");
        return new SandboxQueryException(SandboxFailure.Unavailable, UnavailableMessage, innerException: exception);
    }

    /// <summary>PostgreSQL counts code points; editors count UTF-16 code units.</summary>
    private static int? ToUtf16Position(string sql, int position) =>
        position <= 0
            ? null
            : sql.EnumerateRunes().Take(position - 1).Sum(rune => rune.Utf16SequenceLength) + 1;

    private static string QuoteIdentifier(string identifier) => $"\"{identifier.Replace("\"", "\"\"")}\"";
}
