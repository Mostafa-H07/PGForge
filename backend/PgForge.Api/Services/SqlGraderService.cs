using System.Text.RegularExpressions;
using PgForge.Api.Models;

namespace PgForge.Api.Services;

public sealed class SqlGraderService(
    SandboxRunnerService sandboxRunner,
    ReferenceResultCache references,
    ILogger<SqlGraderService> logger)
{
    public Task<GradeResponse> RunAsync(
        ProblemSpec problem,
        string userSql,
        CancellationToken cancellationToken = default) =>
        ExecuteAsync(problem, userSql, grade: false, cancellationToken);

    public Task<GradeResponse> SubmitAsync(
        ProblemSpec problem,
        string userSql,
        CancellationToken cancellationToken = default) =>
        ExecuteAsync(problem, userSql, grade: true, cancellationToken);

    private async Task<GradeResponse> ExecuteAsync(
        ProblemSpec problem,
        string userSql,
        bool grade,
        CancellationToken cancellationToken)
    {
        var warnings = new List<string>();
        try
        {
            var scan = SqlStatementScanner.Scan(userSql);
            if (SqlGuard.Check(scan, problem.Mode) is { } rejection)
            {
                return Failure(warnings, rejection);
            }

            AddTrapWarnings(problem, scan.CodeOnly, warnings);
            var actual = await sandboxRunner.ExecuteAsync(userSql, problem.Schema, problem.Mode, cancellationToken);
            return grade
                ? Grade(problem, actual, warnings)
                : new GradeResponse(false, actual, null, warnings, null, null, null, null, null, null, null);
        }
        catch (SandboxQueryException exception)
        {
            return Failure(warnings, exception.Message, exception.Position);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "Unexpected failure while running problem {ProblemId}.", problem.Id);
            return Failure(warnings, "The query could not be evaluated because of an internal error.");
        }
    }

    private GradeResponse Grade(ProblemSpec problem, QueryResultTable actual, List<string> warnings)
    {
        var expected = references.GetExpected(problem.Id)
            ?? throw new InvalidOperationException($"No reference result is cached for '{problem.Id}'.");
        var comparison = ResultComparer.Compare(actual, expected, problem.OrderSensitive);
        var passed = comparison.Reason is null;

        return new GradeResponse(
            passed,
            actual,
            expected,
            warnings,
            null,
            null,
            comparison.Reason,
            comparison.MissingRows,
            comparison.ExtraRows,
            passed ? problem.ReferenceSql : null,
            passed ? problem.EfCoreReference : null);
    }

    private void AddTrapWarnings(ProblemSpec problem, string codeOnlySql, List<string> warnings)
    {
        foreach (var trap in problem.Traps)
        {
            try
            {
                if (trap.Regex?.IsMatch(codeOnlySql) == true)
                {
                    warnings.Add(trap.Warning);
                }
            }
            catch (RegexMatchTimeoutException exception)
            {
                logger.LogWarning(exception, "Trap pattern timed out for problem {ProblemId}.", problem.Id);
            }
        }
    }

    private static GradeResponse Failure(List<string> warnings, string error, int? position = null) =>
        new(false, null, null, warnings, error, position, null, null, null, null, null);
}
