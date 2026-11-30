using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using PgForge.Api.Models;

namespace PgForge.Api.Services;

public sealed class SqlGraderService(SandboxRunnerService sandboxRunner)
{
    public async Task<GradeResponse> RunAsync(
        ProblemSpec problem,
        string userSql,
        CancellationToken cancellationToken = default)
    {
        var warnings = FindTrapWarnings(problem, userSql);
        try
        {
            var actual = await sandboxRunner.ExecuteAsync(userSql, problem.Schema, cancellationToken);
            return new GradeResponse(false, actual, null, warnings, null, null, null);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            return new GradeResponse(false, null, null, warnings, exception.Message, null, null);
        }
    }

    public async Task<GradeResponse> SubmitAsync(
        ProblemSpec problem,
        string userSql,
        CancellationToken cancellationToken = default)
    {
        var warnings = FindTrapWarnings(problem, userSql);
        try
        {
            var actual = await sandboxRunner.ExecuteAsync(userSql, problem.Schema, cancellationToken);
            var expected = await sandboxRunner.ExecuteAsync(problem.ReferenceSql, problem.Schema, cancellationToken);
            var passed = AreEquivalent(actual, expected, problem.OrderSensitive);

            return new GradeResponse(
                passed,
                actual,
                expected,
                warnings,
                passed ? null : "The result does not match the expected output.",
                passed ? problem.ReferenceSql : null,
                passed ? problem.EfCoreReference : null);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            return new GradeResponse(false, null, null, warnings, exception.Message, null, null);
        }
    }

    private static List<string> FindTrapWarnings(ProblemSpec problem, string userSql)
    {
        var warnings = new List<string>();
        foreach (var trap in problem.Traps)
        {
            if (Regex.IsMatch(
                    userSql,
                    trap.Pattern,
                    RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
                    TimeSpan.FromMilliseconds(100)))
            {
                warnings.Add(trap.Warning);
            }
        }

        return warnings;
    }

    private static bool AreEquivalent(QueryResultTable actual, QueryResultTable expected, bool orderSensitive)
    {
        if (!actual.Columns.SequenceEqual(expected.Columns, StringComparer.Ordinal) ||
            actual.Rows.Count != expected.Rows.Count)
        {
            return false;
        }

        if (orderSensitive)
        {
            return actual.Rows.Zip(expected.Rows)
                .All(pair => pair.First.SequenceEqual(pair.Second, StringComparer.Ordinal));
        }

        var actualRows = actual.Rows.Select(Canonicalize).OrderBy(row => row, StringComparer.Ordinal);
        var expectedRows = expected.Rows.Select(Canonicalize).OrderBy(row => row, StringComparer.Ordinal);
        return actualRows.SequenceEqual(expectedRows, StringComparer.Ordinal);
    }

    private static string Canonicalize(List<string?> row)
    {
        var builder = new StringBuilder();
        foreach (var value in row)
        {
            if (value is null)
            {
                builder.Append("-1:");
            }
            else
            {
                builder.Append(value.Length).Append(':').Append(value);
            }

            builder.Append('|');
        }

        return builder.ToString();
    }
}
