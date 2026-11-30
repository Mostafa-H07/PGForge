using Microsoft.AspNetCore.Mvc;
using PgForge.Api.Models;
using PgForge.Api.Services;

namespace PgForge.Api.Controllers;

[ApiController]
[Route("api")]
public sealed class ProblemsController(
    ProblemCatalogService catalog,
    SandboxRunnerService sandboxRunner,
    SqlGraderService grader) : ControllerBase
{
    [HttpGet("problems")]
    public ActionResult<IReadOnlyList<ProblemSummaryDto>> GetProblems() => Ok(catalog.GetAll());

    [HttpGet("problems/{id}")]
    public ActionResult<ProblemDetailDto> GetProblem(string id)
    {
        var problem = catalog.GetDetail(id);
        return problem is null ? NotFound() : Ok(problem);
    }

    [HttpGet("problems/{id}/solution")]
    public ActionResult<ReferenceSolutionDto> GetSolution(string id)
    {
        var problem = catalog.Find(id);
        return problem is null
            ? NotFound()
            : Ok(new ReferenceSolutionDto(problem.ReferenceSql, problem.EfCoreReference));
    }

    [HttpGet("schemas/{schemaName}")]
    public async Task<ActionResult<IReadOnlyList<TableSchemaDto>>> GetSchema(
        string schemaName,
        CancellationToken cancellationToken)
    {
        try
        {
            return Ok(await sandboxRunner.GetSchemaMetadataAsync(schemaName, cancellationToken));
        }
        catch (ArgumentException)
        {
            return BadRequest(new { error = "The schema name is invalid." });
        }
    }

    [HttpPost("problems/{id}/run")]
    public async Task<ActionResult<GradeResponse>> Run(
        string id,
        [FromBody] SqlRequest request,
        CancellationToken cancellationToken)
    {
        var problem = catalog.Find(id);
        if (problem is null)
        {
            return NotFound();
        }

        if (string.IsNullOrWhiteSpace(request.Sql))
        {
            return BadRequest(new { error = "SQL must not be empty." });
        }

        return Ok(await grader.RunAsync(problem, request.Sql, cancellationToken));
    }

    [HttpPost("problems/{id}/submit")]
    public async Task<ActionResult<GradeResponse>> Submit(
        string id,
        [FromBody] SqlRequest request,
        CancellationToken cancellationToken)
    {
        var problem = catalog.Find(id);
        if (problem is null)
        {
            return NotFound();
        }

        if (string.IsNullOrWhiteSpace(request.Sql))
        {
            return BadRequest(new { error = "SQL must not be empty." });
        }

        return Ok(await grader.SubmitAsync(problem, request.Sql, cancellationToken));
    }
}
