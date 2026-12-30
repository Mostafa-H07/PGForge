using System.Text.RegularExpressions;
using PgForge.Api.Models;
using YamlDotNet.Core;
using YamlDotNet.Serialization;
using YamlDotNet.Serialization.NamingConventions;

namespace PgForge.Api.Services;

/// <summary>Loads and validates the YAML problems. An invalid file stops the API from starting.</summary>
public sealed partial class ProblemCatalogService
{
    private static readonly string[] Difficulties = ["Easy", "Medium", "Hard"];
    private static readonly TimeSpan TrapTimeout = TimeSpan.FromMilliseconds(100);

    private readonly Dictionary<string, ProblemSpec> _byId;

    public ProblemCatalogService(IConfiguration configuration, IWebHostEnvironment environment)
    {
        var configuredPath = configuration["ProblemsPath"];
        var mountedPath = string.IsNullOrWhiteSpace(configuredPath) ? "/app/problems" : configuredPath;
        var localPath = Path.GetFullPath(Path.Combine(environment.ContentRootPath, "../../problems"));
        var problemsPath = Directory.Exists(mountedPath) ? mountedPath : localPath;

        if (!Directory.Exists(problemsPath))
        {
            throw new DirectoryNotFoundException($"Problem directory was not found: {problemsPath}");
        }

        var errors = new List<string>();
        _byId = Load(problemsPath, errors);
        if (_byId.Count == 0 && errors.Count == 0)
        {
            errors.Add($"No YAML problems were found in {problemsPath}.");
        }

        if (errors.Count > 0)
        {
            throw new InvalidDataException("The problem catalog is invalid:\n- " + string.Join("\n- ", errors));
        }

        All = _byId.Values
            .OrderBy(problem => problem.Schema, StringComparer.Ordinal)
            .ThenBy(problem => NaturalKey(problem.Section), StringComparer.OrdinalIgnoreCase)
            .ThenBy(problem => Array.IndexOf(Difficulties, problem.Difficulty))
            .ThenBy(problem => problem.Title, StringComparer.OrdinalIgnoreCase)
            .ToList();
        Schemas = All.Select(problem => problem.Schema).Distinct(StringComparer.Ordinal).ToList();
    }

    /// <summary>Every loaded problem, sorted by schema, section (natural order), difficulty and title.</summary>
    public IReadOnlyList<ProblemSpec> All { get; }

    public IReadOnlyList<string> Schemas { get; }

    public ProblemSpec? Find(string id) => _byId.GetValueOrDefault(id);

    [GeneratedRegex(@"\A[a-zA-Z_][a-zA-Z0-9_]*\z", RegexOptions.CultureInvariant)]
    internal static partial Regex SchemaName();

    private static Dictionary<string, ProblemSpec> Load(string problemsPath, List<string> errors)
    {
        var deserializer = new DeserializerBuilder()
            .WithNamingConvention(CamelCaseNamingConvention.Instance)
            .Build();
        var loaded = new Dictionary<string, ProblemSpec>(StringComparer.OrdinalIgnoreCase);

        foreach (var file in Directory.EnumerateFiles(problemsPath, "*.yaml").Order(StringComparer.Ordinal))
        {
            var fileName = Path.GetFileName(file);
            List<ProblemSpec?>? problems;
            try
            {
                using var reader = File.OpenText(file);
                problems = deserializer.Deserialize<List<ProblemSpec?>?>(reader);
            }
            catch (YamlException exception)
            {
                errors.Add($"{fileName}: {exception.Message} {exception.InnerException?.Message}".TrimEnd());
                continue;
            }

            if (problems is null || problems.Count == 0)
            {
                errors.Add($"{fileName}: no problems were found.");
                continue;
            }

            for (var index = 0; index < problems.Count; index++)
            {
                var problem = problems[index] ?? new ProblemSpec();
                var hasId = !string.IsNullOrWhiteSpace(problem.Id);
                var label = $"{fileName}: {(hasId ? problem.Id : $"problem #{index + 1}")}";
                var normalised = Normalise(problem, label, errors);
                if (hasId && !loaded.TryAdd(problem.Id, normalised))
                {
                    errors.Add($"{label}: duplicate problem id.");
                }
            }
        }

        return loaded;
    }

    private static ProblemSpec Normalise(ProblemSpec problem, string label, List<string> errors)
    {
        (string Name, string? Value)[] required =
        [
            ("id", problem.Id),
            ("schema", problem.Schema),
            ("section", problem.Section),
            ("difficulty", problem.Difficulty),
            ("mode", problem.Mode),
            ("title", problem.Title),
            ("prompt", problem.Prompt),
            ("referenceSql", problem.ReferenceSql),
            ("efCoreReference", problem.EfCoreReference),
        ];
        var missing = required
            .Where(field => string.IsNullOrWhiteSpace(field.Value))
            .Select(field => field.Name)
            .ToHashSet();
        errors.AddRange(missing.Select(name => $"{label}: '{name}' is required."));

        if (!missing.Contains("schema") && !SchemaName().IsMatch(problem.Schema))
        {
            errors.Add($"{label}: schema '{problem.Schema}' is not a valid identifier.");
        }

        var difficulty = Difficulties.FirstOrDefault(
            value => string.Equals(value, problem.Difficulty, StringComparison.OrdinalIgnoreCase));
        if (difficulty is null && !missing.Contains("difficulty"))
        {
            errors.Add($"{label}: difficulty '{problem.Difficulty}' must be easy, medium or hard.");
        }

        if (!missing.Contains("mode") && problem.Mode != ProblemModes.Select)
        {
            errors.Add($"{label}: mode '{problem.Mode}' is not supported (expected '{ProblemModes.Select}').");
        }

        return problem with
        {
            Difficulty = difficulty ?? problem.Difficulty,
            Traps = CompileTraps(problem.Traps, label, errors),
        };
    }

    private static List<TrapSpec> CompileTraps(List<TrapSpec>? traps, string label, List<string> errors)
    {
        var compiled = new List<TrapSpec>();
        foreach (var trap in traps ?? [])
        {
            if (string.IsNullOrWhiteSpace(trap?.Pattern) || string.IsNullOrWhiteSpace(trap.Warning))
            {
                errors.Add($"{label}: every trap needs a pattern and a warning.");
                continue;
            }

            try
            {
                compiled.Add(trap with
                {
                    Regex = new Regex(
                        trap.Pattern,
                        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
                        TrapTimeout),
                });
            }
            catch (ArgumentException exception)
            {
                errors.Add($"{label}: trap pattern '{trap.Pattern}' does not compile: {exception.Message}");
            }
        }

        return compiled;
    }

    /// <summary>Pads numbers so that "10. X" sorts after "2. X".</summary>
    private static string NaturalKey(string value) =>
        Digits().Replace(value, match => match.Value.PadLeft(8, '0'));

    [GeneratedRegex("[0-9]+", RegexOptions.CultureInvariant)]
    private static partial Regex Digits();
}
