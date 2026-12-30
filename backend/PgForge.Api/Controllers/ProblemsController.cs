using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using PgForge.Api.Models;
using PgForge.Api.Services;

namespace PgForge.Api.Controllers;

[ApiController]
[Route("api")]
public sealed class ProblemsController(
    ProblemCatalogService catalog,
    ReferenceResultCache references,
    SandboxRunnerService sandboxRunner,
    SqlGraderService grader) : ControllerBase
{
    private static readonly TimeSpan WarmUpWait = TimeSpan.FromSeconds(10);

    [HttpGet("health/problems")]
    public ActionResult<ProblemHealthReportDto> GetProblemHealth()
    {
        var report = references.GetHealth();
        return report.Ready ? Ok(report) : StatusCode(StatusCodes.Status503ServiceUnavailable, report);
    }

    [HttpGet("problems")]
    public async Task<ActionResult<IReadOnlyList<ProblemSummaryDto>>> GetProblems(CancellationToken cancellationToken)
    {
        if (!await references.WaitUntilReadyAsync(WarmUpWait, cancellationToken))
        {
            return WarmingUp();
        }

        return Ok(catalog.All
            .Where(problem => references.IsAvailable(problem.Id))
            .Select(problem => new ProblemSummaryDto(
                problem.Id, problem.Schema, problem.Section, problem.Difficulty, problem.Title, problem.Mode))
            .ToList());
    }

    [HttpGet("problems/{id}")]
    public async Task<ActionResult<ProblemDetailDto>> GetProblem(string id, CancellationToken cancellationToken)
    {
        var (problem, failure) = await FindProblemAsync(id, cancellationToken);
        return problem is null
            ? failure!
            : Ok(new ProblemDetailDto(
                problem.Id,
                problem.Schema,
                problem.Section,
                problem.Difficulty,
                problem.Title,
                problem.Prompt,
                problem.Mode,
                problem.OrderSensitive));
    }

    [HttpGet("problems/{id}/solution")]
    public async Task<ActionResult<ReferenceSolutionDto>> GetSolution(string id, CancellationToken cancellationToken)
    {
        var (problem, failure) = await FindProblemAsync(id, cancellationToken);
        return problem is null
            ? failure!
            : Ok(new ReferenceSolutionDto(problem.ReferenceSql, problem.EfCoreReference));
    }

    [HttpPost("problems/{id}/run")]
    public async Task<ActionResult<GradeResponse>> Run(
        string id,
        [FromBody] SqlRequest request,
        CancellationToken cancellationToken)
    {
        var (problem, failure) = await FindProblemAsync(id, cancellationToken);
        return problem is null ? failure! : Ok(await grader.RunAsync(problem, request.Sql, cancellationToken));
    }

    [HttpPost("problems/{id}/submit")]
    public async Task<ActionResult<GradeResponse>> Submit(
        string id,
        [FromBody] SqlRequest request,
        CancellationToken cancellationToken)
    {
        var (problem, failure) = await FindProblemAsync(id, cancellationToken);
        return problem is null ? failure! : Ok(await grader.SubmitAsync(problem, request.Sql, cancellationToken));
    }

    [HttpGet("schemas")]
    public async Task<ActionResult<IReadOnlyList<SchemaSummaryDto>>> GetSchemas(CancellationToken cancellationToken)
    {
        if (!await references.WaitUntilReadyAsync(WarmUpWait, cancellationToken))
        {
            return WarmingUp();
        }

        return Ok(catalog.Schemas
            .Select(schema => new SchemaSummaryDto(
                schema,
                catalog.All.Count(problem => problem.Schema == schema && references.IsAvailable(problem.Id))))
            .ToList());
    }

    [HttpGet("schemas/{schemaName}")]
    public async Task<ActionResult<IReadOnlyList<TableSchemaDto>>> GetSchema(
        string schemaName,
        CancellationToken cancellationToken)
    {
        if (!catalog.Schemas.Contains(schemaName, StringComparer.Ordinal))
        {
            return NotFound(new { error = $"Unknown schema '{schemaName}'." });
        }

        try
        {
            return Ok(await sandboxRunner.GetSchemaMetadataAsync(schemaName, cancellationToken));
        }
        catch (SandboxQueryException exception)
        {
            return Unavailable(exception);
        }
    }

    [HttpGet("schemas/{schemaName}/tables/{tableName}/preview")]
    public async Task<ActionResult<QueryResultTable>> PreviewTable(
        string schemaName,
        string tableName,
        CancellationToken cancellationToken,
        [FromQuery, Range(1, 50)] int limit = 10)
    {
        if (!catalog.Schemas.Contains(schemaName, StringComparer.Ordinal))
        {
            return NotFound(new { error = $"Unknown schema '{schemaName}'." });
        }

        try
        {
            var tables = await sandboxRunner.GetSchemaMetadataAsync(schemaName, cancellationToken);
            return tables.Any(table => string.Equals(table.TableName, tableName, StringComparison.Ordinal))
                ? Ok(await sandboxRunner.PreviewTableAsync(schemaName, tableName, limit, cancellationToken))
                : NotFound(new { error = $"Unknown table '{schemaName}.{tableName}'." });
        }
        catch (SandboxQueryException exception)
        {
            return Unavailable(exception);
        }
    }

    private async Task<(ProblemSpec? Problem, ActionResult? Failure)> FindProblemAsync(
        string id,
        CancellationToken cancellationToken)
    {
        if (!await references.WaitUntilReadyAsync(WarmUpWait, cancellationToken))
        {
            return (null, WarmingUp());
        }

        var problem = catalog.Find(id);
        return problem is not null && references.IsAvailable(problem.Id)
            ? (problem, null)
            : (null, NotFound(new { error = $"Unknown problem '{id}'." }));
    }

    private ObjectResult WarmingUp() => StatusCode(
        StatusCodes.Status503ServiceUnavailable,
        new { error = "The sandbox database is still starting. Try again in a few seconds." });

    private ObjectResult Unavailable(SandboxQueryException exception) => StatusCode(
        StatusCodes.Status503ServiceUnavailable,
        new { error = exception.Message });
}
