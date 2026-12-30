using System.Globalization;
using System.Text;
using PgForge.Api.Models;

namespace PgForge.Api.Services;

/// <param name="Reason">Null when the results match.</param>
public sealed record ResultComparison(
    string? Reason,
    List<List<string?>>? MissingRows = null,
    List<List<string?>>? ExtraRows = null);

/// <summary>Compares a learner's result with the expected one: strict on column count and order, tolerant on column names and numeric formatting.</summary>
public static class ResultComparer
{
    private const int MaxSampleRows = 5;

    public static ResultComparison Compare(QueryResultTable actual, QueryResultTable expected, bool orderSensitive)
    {
        // Aliases are the learner's choice: only the number of columns has to match.
        if (actual.Columns.Count != expected.Columns.Count)
        {
            return new ResultComparison(
                $"Columns differ — expected [{string.Join(", ", expected.Columns)}], got [{string.Join(", ", actual.Columns)}]");
        }

        if (actual.Truncated)
        {
            return new ResultComparison(
                $"Row count differs — expected {expected.Rows.Count}, got more than {actual.Rows.Count} (your result was truncated)");
        }

        var numericColumns = actual.ColumnTypes
            .Zip(expected.ColumnTypes, (left, right) => IsNumeric(left) && IsNumeric(right))
            .ToArray();
        var actualKeys = actual.Rows.Select(row => Canonicalize(row, numericColumns)).ToList();
        var expectedKeys = expected.Rows.Select(row => Canonicalize(row, numericColumns)).ToList();
        var missing = Subtract(expectedKeys, actualKeys);
        var extra = Subtract(actualKeys, expectedKeys);

        if (missing.Count == 0 && extra.Count == 0)
        {
            var orderDiffers = orderSensitive && !actualKeys.SequenceEqual(expectedKeys, StringComparer.Ordinal);
            return new ResultComparison(orderDiffers ? "Rows match but order differs" : null);
        }

        var details = Describe(missing.Count, extra.Count);
        var reason = actual.Rows.Count == expected.Rows.Count
            ? details
            : $"Row count differs — expected {expected.Rows.Count}, got {actual.Rows.Count} ({details})";
        return new ResultComparison(reason, Sample(missing, expected.Rows), Sample(extra, actual.Rows));
    }

    private static string Describe(int missing, int extra)
    {
        var parts = new List<string>(2);
        if (missing > 0)
        {
            parts.Add($"{missing} expected {(missing == 1 ? "row" : "rows")} missing");
        }

        if (extra > 0)
        {
            parts.Add($"{extra} unexpected {(extra == 1 ? "row" : "rows")}");
        }

        return string.Join(", ", parts);
    }

    /// <summary>Multiset difference: the indexes of the entries in <paramref name="left"/> without a partner.</summary>
    private static List<int> Subtract(List<string> left, List<string> right)
    {
        var available = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var key in right)
        {
            available[key] = available.GetValueOrDefault(key) + 1;
        }

        var unmatched = new List<int>();
        for (var index = 0; index < left.Count; index++)
        {
            var count = available.GetValueOrDefault(left[index]);
            if (count > 0)
            {
                available[left[index]] = count - 1;
            }
            else
            {
                unmatched.Add(index);
            }
        }

        return unmatched;
    }

    private static List<List<string?>> Sample(List<int> indexes, List<List<string?>> rows) =>
        indexes.Take(MaxSampleRows).Select(index => rows[index]).ToList();

    /// <summary>Accepts type names with a modifier, such as numeric(10,2), but not arrays.</summary>
    private static bool IsNumeric(string typeName)
    {
        var parenthesis = typeName.IndexOf('(');
        var baseName = parenthesis >= 0 && typeName.EndsWith(')') ? typeName[..parenthesis] : typeName;
        return baseName is "smallint" or "integer" or "bigint" or "numeric" or "real" or "double precision";
    }

    private static string NormaliseNumber(string text)
    {
        if (decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var exact))
        {
            var rounded = Math.Round(exact, 6, MidpointRounding.AwayFromZero);
            return rounded == 0 ? "0" : rounded.ToString("0.######", CultureInfo.InvariantCulture);
        }

        // Outside decimal's range, NaN or Infinity.
        return double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var approximate)
            ? approximate.ToString("R", CultureInfo.InvariantCulture)
            : text;
    }

    private static string Canonicalize(List<string?> row, bool[] numericColumns)
    {
        var builder = new StringBuilder();
        for (var index = 0; index < row.Count; index++)
        {
            if (row[index] is not { } value)
            {
                builder.Append("-1:|");
                continue;
            }

            if (numericColumns[index])
            {
                value = NormaliseNumber(value);
            }

            builder.Append(value.Length).Append(':').Append(value).Append('|');
        }

        return builder.ToString();
    }
}
