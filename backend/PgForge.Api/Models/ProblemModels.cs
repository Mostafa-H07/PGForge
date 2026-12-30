using System.Text.RegularExpressions;
using YamlDotNet.Serialization;

namespace PgForge.Api.Models;

public static class ProblemModes
{
    public const string Select = "select";
}

public sealed record TrapSpec
{
    public string Pattern { get; init; } = string.Empty;
    public string Warning { get; init; } = string.Empty;

    /// <summary>Compiled by the catalog when the problem is loaded.</summary>
    [YamlIgnore]
    public Regex? Regex { get; init; }
}

public sealed record ProblemSpec
{
    public string Id { get; init; } = string.Empty;
    public string Schema { get; init; } = string.Empty;
    public string Section { get; init; } = string.Empty;
    public string Difficulty { get; init; } = string.Empty;
    public string Mode { get; init; } = string.Empty;
    public bool OrderSensitive { get; init; }
    public string Title { get; init; } = string.Empty;
    public string Prompt { get; init; } = string.Empty;
    public string ReferenceSql { get; init; } = string.Empty;
    public string EfCoreReference { get; init; } = string.Empty;
    public List<TrapSpec> Traps { get; init; } = [];
}

public sealed record ProblemSummaryDto(
    string Id,
    string Schema,
    string Section,
    string Difficulty,
    string Title,
    string Mode);

public sealed record ProblemDetailDto(
    string Id,
    string Schema,
    string Section,
    string Difficulty,
    string Title,
    string Prompt,
    string Mode,
    bool OrderSensitive);

public sealed record ReferenceSolutionDto(string ReferenceSql, string EfCoreReference);

public sealed record QueryResultTable(
    List<string> Columns,
    List<string> ColumnTypes,
    List<List<string?>> Rows,
    bool Truncated);

public sealed record GradeResponse(
    bool Passed,
    QueryResultTable? Actual,
    QueryResultTable? Expected,
    List<string> TrapWarnings,
    string? Error,
    int? ErrorPosition,
    string? MismatchReason,
    List<List<string?>>? MissingRows,
    List<List<string?>>? ExtraRows,
    string? ReferenceSql,
    string? EfCoreReference);

public sealed record SchemaSummaryDto(string Name, int ProblemCount);

public sealed record TableSchemaDto(string TableName, List<ColumnSchemaDto> Columns);

public sealed record ColumnSchemaDto(
    string ColumnName,
    string DataType,
    bool IsNullable,
    string? DefaultValue,
    bool IsPrimaryKey,
    string? ForeignKey);

public sealed record ProblemHealthDto(
    string Id,
    string Schema,
    string Status,
    string? Error,
    int? ReferenceRowCount);

public sealed record ProblemHealthReportDto(
    bool Ready,
    int Total,
    int Ok,
    int Excluded,
    IReadOnlyList<ProblemHealthDto> Problems);

public sealed record SqlRequest(string Sql);
