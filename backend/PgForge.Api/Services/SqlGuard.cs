using System.Text.RegularExpressions;
using PgForge.Api.Models;

namespace PgForge.Api.Services;

/// <summary>
/// Rejects SQL that does not fit the problem's mode before it reaches the database. This gives
/// friendly errors and a first line of defence; the read-only transaction and the sandbox role's
/// privileges are what actually enforce safety.
/// </summary>
public static partial class SqlGuard
{
    private sealed record ModeRules(IReadOnlySet<string> AllowedFirstKeywords, string Rejection);

    private static readonly IReadOnlyDictionary<string, ModeRules> Rules = new Dictionary<string, ModeRules>
    {
        [ProblemModes.Select] = new(
            new HashSet<string>(StringComparer.Ordinal) { "SELECT", "WITH", "VALUES", "TABLE" },
            "Only a single SELECT query is allowed for this problem."),
    };

    /// <returns>A friendly error, or null when the SQL is acceptable.</returns>
    public static string? Check(SqlScanResult scan, string mode)
    {
        if (!Rules.TryGetValue(mode, out var rules))
        {
            return $"Problem mode '{mode}' is not supported.";
        }

        if (scan.Statements.Count == 0)
        {
            return "Write a query first: there is no SQL to run.";
        }

        if (scan.Statements.Count > 1
            || scan.Statements[0].FirstKeyword is not { } keyword
            || !rules.AllowedFirstKeywords.Contains(keyword))
        {
            return rules.Rejection;
        }

        var call = ForbiddenCall().Match(scan.IdentifierText);
        return call.Success
            ? $"The function {call.Groups[1].Value.ToLowerInvariant()}() is not allowed in the sandbox."
            : null;
    }

    [GeneratedRegex(
        @"(?<![\w$])(pg_sleep\w*|set_config|pg_advisory\w*|pg_try_advisory\w*|pg_notify|dblink\w*|lo_import|lo_export"
        + @"|pg_read_file|pg_read_binary_file|pg_ls_dir|pg_terminate_backend|pg_cancel_backend|pg_reload_conf)\s*\(",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ForbiddenCall();
}
