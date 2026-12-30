namespace PgForge.Api.Models;

public sealed record TrapSpec
{
    public string Pattern { get; init; } = string.Empty;
    public string Warning { get; init; } = string.Empty;
}

public sealed record ProblemSpec
{
    public string Id { get; init; } = string.Empty;
    public string Schema { get; init; } = string.Empty;
    public string Section { get; init; } = string.Empty;
    public string Difficulty { get; init; } = string.Empty;
    public bool OrderSensitive { get; init; }
    public string Title { get; init; } = string.Empty;
    public string Prompt { get; init; } = string.Empty;
    public string ReferenceSql { get; init; } = string.Empty;
    public string EfCoreReference { get; init; } = string.Empty;
    public List<TrapSpec> Traps { get; init; } = [];
}

public sealed record ProblemSummaryDto(string Id, string Schema, string Section, string Difficulty, string Title);

public sealed record ProblemDetailDto(
    string Id,
    string Schema,
    string Section,
    string Difficulty,
    string Title,
    string Prompt);

public sealed record ReferenceSolutionDto(string ReferenceSql, string EfCoreReference);

public sealed record QueryResultTable(List<string> Columns, List<List<string?>> Rows);

public sealed record GradeResponse(
    bool Passed,
    QueryResultTable? Actual,
    QueryResultTable? Expected,
    List<string> TrapWarnings,
    string? Error,
    string? ReferenceSql,
    string? EfCoreReference);

public sealed record TableSchemaDto(string TableName, List<ColumnSchemaDto> Columns);

public sealed record ColumnSchemaDto(
    string ColumnName,
    string DataType,
    bool IsNullable,
    string? DefaultValue);

public sealed record SqlRequest(string Sql);
