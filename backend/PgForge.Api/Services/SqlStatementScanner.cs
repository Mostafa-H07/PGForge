using System.Text;
using System.Text.RegularExpressions;

namespace PgForge.Api.Services;

/// <summary>A top-level statement. <see cref="FirstKeyword"/> is upper-cased and ignores leading parentheses.</summary>
public sealed record SqlStatement(string Text, string? FirstKeyword);

/// <param name="Statements">Non-empty top-level statements.</param>
/// <param name="CodeOnly">The input with comments, string literals and quoted identifiers blanked; same length.</param>
/// <param name="IdentifierText">
/// Like <paramref name="CodeOnly"/>, but quoted identifiers keep their content (without the quotes),
/// so <c>"pg_sleep"(1)</c> is still recognisable as a call.
/// </param>
public sealed record SqlScanResult(IReadOnlyList<SqlStatement> Statements, string CodeOnly, string IdentifierText);

/// <summary>
/// Lexes just enough PostgreSQL to tell code from literals and comments. Mirrors the frontend's
/// isSqlCodePosition state machine and additionally follows the server lexer where a mismatch would
/// let a statement separator hide: E'' backslash escapes, '$' inside identifiers, and line comments
/// that end at a carriage return.
/// </summary>
public static partial class SqlStatementScanner
{
    public static SqlScanResult Scan(string sql)
    {
        var codeOnly = new StringBuilder(sql);
        var identifierText = new StringBuilder(sql);
        var statements = new List<SqlStatement>();
        var statementStart = 0;
        var statementHasContent = false;
        var index = 0;

        void EndStatement(int end)
        {
            if (statementHasContent)
            {
                var keyword = FirstWord().Match(codeOnly.ToString(statementStart, end - statementStart));
                statements.Add(new SqlStatement(
                    sql[statementStart..end].Trim(),
                    keyword.Success ? keyword.Groups[1].Value.ToUpperInvariant() : null));
            }

            statementStart = end + 1;
            statementHasContent = false;
        }

        while (index < sql.Length)
        {
            var start = index;
            var current = sql[index];
            var next = index + 1 < sql.Length ? sql[index + 1] : '\0';

            if ((current == '-' && next == '-') || (current == '/' && next == '*'))
            {
                index = current == '-' ? SkipLineComment(sql, index) : SkipBlockComment(sql, index);
                Blank(codeOnly, start, index);
                Blank(identifierText, start, index);
                continue;
            }

            if (current == ';')
            {
                EndStatement(index);
                index++;
                continue;
            }

            if (char.IsWhiteSpace(current))
            {
                index++;
                continue;
            }

            statementHasContent = true;
            if (current == '\'')
            {
                index = SkipSingleQuoted(sql, index, backslashEscapes: false);
                Blank(codeOnly, start, index);
                Blank(identifierText, start, index);
            }
            else if (current == '"')
            {
                index = SkipDoubleQuoted(sql, index);
                Blank(codeOnly, start, index);
                BlankNonIdentifierCharacters(identifierText, start, index);
            }
            else if (current == '$' && DollarTag().Match(sql, index) is { Success: true } tag)
            {
                var close = sql.IndexOf(tag.Value, index + tag.Length, StringComparison.Ordinal);
                index = close < 0 ? sql.Length : close + tag.Length;
                Blank(codeOnly, start, index);
                Blank(identifierText, start, index);
            }
            else if (IsIdentifierStart(current))
            {
                // Consume the whole word so that a$$ is an identifier, not the start of a dollar quote.
                while (index < sql.Length && IsIdentifierPart(sql[index]))
                {
                    index++;
                }

                if (index - start == 1 && current is 'E' or 'e' && index < sql.Length && sql[index] == '\'')
                {
                    index = SkipSingleQuoted(sql, index, backslashEscapes: true);
                    Blank(codeOnly, start, index);
                    Blank(identifierText, start, index);
                }
            }
            else
            {
                index++;
            }
        }

        EndStatement(sql.Length);
        return new SqlScanResult(statements, codeOnly.ToString(), identifierText.ToString());
    }

    private static int SkipLineComment(string sql, int index)
    {
        while (index < sql.Length && sql[index] is not ('\n' or '\r'))
        {
            index++;
        }

        return index;
    }

    private static int SkipBlockComment(string sql, int index)
    {
        var depth = 0;
        while (index < sql.Length)
        {
            var rest = sql.AsSpan(index);
            if (rest.StartsWith("/*"))
            {
                depth++;
                index += 2;
            }
            else if (rest.StartsWith("*/"))
            {
                index += 2;
                if (--depth == 0)
                {
                    return index;
                }
            }
            else
            {
                index++;
            }
        }

        return sql.Length;
    }

    private static int SkipSingleQuoted(string sql, int index, bool backslashEscapes)
    {
        index++;
        while (index < sql.Length)
        {
            if (backslashEscapes && sql[index] == '\\')
            {
                index += 2;
            }
            else if (sql[index] != '\'')
            {
                index++;
            }
            else if (index + 1 < sql.Length && sql[index + 1] == '\'')
            {
                index += 2;
            }
            else
            {
                index++;

                // 'a' <newline> 'b' is one literal and keeps its escape mode.
                if (!backslashEscapes || LiteralContinuation().Match(sql, index) is not { Success: true } continuation)
                {
                    return index;
                }

                index += continuation.Length;
            }
        }

        return sql.Length;
    }

    private static int SkipDoubleQuoted(string sql, int index)
    {
        index++;
        while (index < sql.Length)
        {
            if (sql[index] != '"')
            {
                index++;
            }
            else if (index + 1 < sql.Length && sql[index + 1] == '"')
            {
                index += 2;
            }
            else
            {
                return index + 1;
            }
        }

        return sql.Length;
    }

    private static void Blank(StringBuilder text, int start, int end)
    {
        for (var i = start; i < end; i++)
        {
            if (text[i] is not ('\n' or '\r'))
            {
                text[i] = ' ';
            }
        }
    }

    private static void BlankNonIdentifierCharacters(StringBuilder text, int start, int end)
    {
        for (var i = start; i < end; i++)
        {
            if (!IsIdentifierPart(text[i]))
            {
                text[i] = ' ';
            }
        }
    }

    private static bool IsIdentifierStart(char value) => char.IsAsciiLetter(value) || value is '_' or >= '\u0080';

    private static bool IsIdentifierPart(char value) =>
        IsIdentifierStart(value) || char.IsAsciiDigit(value) || value == '$';

    [GeneratedRegex(@"\G\$(?:[A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*)?\$", RegexOptions.CultureInvariant)]
    private static partial Regex DollarTag();

    [GeneratedRegex(@"\G[ \t\f\v]*(?:--[^\r\n]*)?[\r\n](?:\s|--[^\r\n]*[\r\n])*'", RegexOptions.CultureInvariant)]
    private static partial Regex LiteralContinuation();

    [GeneratedRegex(@"^[\s(]*([A-Za-z_]+)", RegexOptions.CultureInvariant)]
    private static partial Regex FirstWord();
}
