using System.Collections.Concurrent;
using PgForge.Api.Models;

namespace PgForge.Api.Services;

/// <summary>
/// Runs every reference query once at startup and keeps the results for grading. Problems whose
/// reference fails, is truncated or returns no rows are excluded from the API.
/// </summary>
public sealed class ReferenceResultCache(
    ProblemCatalogService catalog,
    SandboxRunnerService sandboxRunner,
    ILogger<ReferenceResultCache> logger) : BackgroundService
{
    private sealed record Entry(QueryResultTable? Result, string? Error);

    private readonly ConcurrentDictionary<string, Entry> _entries = new(StringComparer.OrdinalIgnoreCase);
    private readonly TaskCompletionSource _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>The expected result, or null if the problem is invalid or not evaluated yet.</summary>
    public QueryResultTable? GetExpected(string problemId) =>
        _entries.TryGetValue(problemId, out var entry) && entry.Error is null ? entry.Result : null;

    public bool IsAvailable(string problemId) => GetExpected(problemId) is not null;

    /// <returns>False if the cache is still not ready after <paramref name="maxWait"/>.</returns>
    public async Task<bool> WaitUntilReadyAsync(TimeSpan maxWait, CancellationToken cancellationToken)
    {
        try
        {
            await _ready.Task.WaitAsync(maxWait, cancellationToken);
            return true;
        }
        catch (TimeoutException)
        {
            return false;
        }
    }

    public ProblemHealthReportDto GetHealth()
    {
        var problems = catalog.All
            .Select(problem => _entries.TryGetValue(problem.Id, out var entry)
                ? new ProblemHealthDto(
                    problem.Id,
                    problem.Schema,
                    entry.Error is null ? "ok" : "error",
                    entry.Error,
                    entry.Result?.Rows.Count)
                : new ProblemHealthDto(problem.Id, problem.Schema, "pending", null, null))
            .ToList();

        return new ProblemHealthReportDto(
            _ready.Task.IsCompletedSuccessfully,
            problems.Count,
            problems.Count(problem => problem.Status == "ok"),
            problems.Count(problem => problem.Status == "error"),
            problems);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        foreach (var problem in catalog.All)
        {
            var entry = await EvaluateAsync(problem, stoppingToken);
            _entries[problem.Id] = entry;
            if (entry.Error is not null)
            {
                logger.LogError("Problem {ProblemId} is EXCLUDED: {Error}", problem.Id, entry.Error);
            }
        }

        _ready.TrySetResult();
        logger.LogInformation(
            "Reference results cached: {Available} of {Total} problems available.",
            _entries.Values.Count(entry => entry.Error is null),
            _entries.Count);
    }

    private async Task<Entry> EvaluateAsync(ProblemSpec problem, CancellationToken stoppingToken)
    {
        if (SqlGuard.Check(SqlStatementScanner.Scan(problem.ReferenceSql), problem.Mode) is { } rejection)
        {
            return new Entry(null, $"The reference query is rejected by the SQL guard: {rejection}");
        }

        var timeoutRetries = 2;
        var delaySeconds = 1;
        while (true)
        {
            try
            {
                var result = await sandboxRunner.ExecuteAsync(
                    problem.ReferenceSql, problem.Schema, problem.Mode, stoppingToken);
                return new Entry(result, result switch
                {
                    { Truncated: true } => "The reference result exceeds the row limit.",
                    { Rows.Count: 0 } => "The reference query returns no rows.",
                    _ => null,
                });
            }
            catch (SandboxQueryException exception) when (
                exception.Failure == SandboxFailure.Unavailable
                || (exception.Failure == SandboxFailure.Timeout && timeoutRetries-- > 0))
            {
                logger.LogWarning(
                    "Reference query for {ProblemId} could not run ({Error}); retrying in {Delay}s.",
                    problem.Id,
                    exception.Message,
                    delaySeconds);
                await Task.Delay(TimeSpan.FromSeconds(delaySeconds), stoppingToken);
                delaySeconds = Math.Min(delaySeconds * 2, 10);
            }
            catch (SandboxQueryException exception)
            {
                return new Entry(null, exception.Message);
            }
        }
    }
}
