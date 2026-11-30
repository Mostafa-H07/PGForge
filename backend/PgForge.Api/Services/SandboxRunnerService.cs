using System.Data;
using System.Globalization;
using System.Text.RegularExpressions;
using Npgsql;
using PgForge.Api.Models;

namespace PgForge.Api.Services;

public sealed class SandboxRunnerService(IConfiguration configuration)
{
    private static readonly Regex ValidSchemaName = new("^[a-zA-Z_][a-zA-Z0-9_]*$", RegexOptions.CultureInvariant);
    private readonly string _connectionString = configuration.GetConnectionString("SandboxDb")
        ?? throw new InvalidOperationException("Connection string 'SandboxDb' is not configured.");

    public async Task<QueryResultTable> ExecuteAsync(
        string sql,
        string schemaName,
        CancellationToken cancellationToken = default)
    {
        if (!ValidSchemaName.IsMatch(schemaName))
        {
            throw new ArgumentException("The schema name is invalid.", nameof(schemaName));
        }

        await using var connection = new NpgsqlConnection(_connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);

        try
        {
            await using (var setup = new NpgsqlCommand(
                $"SET LOCAL search_path TO \"{schemaName}\", public; SET LOCAL statement_timeout = '2000ms';",
                connection,
                transaction))
            {
                await setup.ExecuteNonQueryAsync(cancellationToken);
            }

            await using var command = new NpgsqlCommand(sql, connection, transaction);
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            var columns = Enumerable.Range(0, reader.FieldCount)
                .Select(reader.GetName)
                .ToList();
            var rows = new List<List<string?>>();

            while (await reader.ReadAsync(cancellationToken))
            {
                var row = new List<string?>(reader.FieldCount);
                for (var index = 0; index < reader.FieldCount; index++)
                {
                    row.Add(reader.IsDBNull(index) ? null : FormatValue(reader.GetValue(index)));
                }

                rows.Add(row);
            }

            return new QueryResultTable(columns, rows);
        }
        finally
        {
            await transaction.RollbackAsync(CancellationToken.None);
        }
    }

    public async Task<IReadOnlyList<TableSchemaDto>> GetSchemaMetadataAsync(
        string schemaName,
        CancellationToken cancellationToken = default)
    {
        if (!ValidSchemaName.IsMatch(schemaName))
        {
            throw new ArgumentException("The schema name is invalid.", nameof(schemaName));
        }

        const string sql = """
            SELECT table_name, column_name, data_type, is_nullable, column_default
            FROM information_schema.columns
            WHERE table_schema = @schemaName
            ORDER BY table_name, ordinal_position;
            """;

        await using var connection = new NpgsqlConnection(_connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddWithValue("schemaName", schemaName);

        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var tables = new List<TableSchemaDto>();
        string? currentTable = null;
        List<ColumnSchemaDto>? columns = null;

        while (await reader.ReadAsync(cancellationToken))
        {
            var tableName = reader.GetString(0);
            if (!string.Equals(currentTable, tableName, StringComparison.Ordinal))
            {
                if (currentTable is not null && columns is not null)
                {
                    tables.Add(new TableSchemaDto(currentTable, columns));
                }

                currentTable = tableName;
                columns = new List<ColumnSchemaDto>();
            }

            columns!.Add(new ColumnSchemaDto(
                reader.GetString(1),
                reader.GetString(2),
                string.Equals(reader.GetString(3), "YES", StringComparison.Ordinal),
                reader.IsDBNull(4) ? null : reader.GetString(4)));
        }

        if (currentTable is not null && columns is not null)
        {
            tables.Add(new TableSchemaDto(currentTable, columns));
        }

        return tables;
    }

    private static string FormatValue(object value) => value switch
    {
        DateOnly date => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        DateTime dateTime => dateTime.ToString("yyyy-MM-dd HH:mm:ss.fffffff", CultureInfo.InvariantCulture).TrimEnd('0').TrimEnd('.'),
        decimal number => number.ToString("G29", CultureInfo.InvariantCulture),
        double number => number.ToString("G17", CultureInfo.InvariantCulture),
        float number => number.ToString("G9", CultureInfo.InvariantCulture),
        bool boolean => boolean ? "true" : "false",
        DBNull => null!,
        _ => Convert.ToString(value, CultureInfo.InvariantCulture) ?? string.Empty
    };
}
