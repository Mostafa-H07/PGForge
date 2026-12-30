using System.Collections.ObjectModel;
using PgForge.Api.Models;
using YamlDotNet.Serialization;
using YamlDotNet.Serialization.NamingConventions;

namespace PgForge.Api.Services;

public sealed class ProblemCatalogService
{
    private readonly IReadOnlyDictionary<string, ProblemSpec> _problems;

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

        var deserializer = new DeserializerBuilder()
            .WithNamingConvention(CamelCaseNamingConvention.Instance)
            .Build();
        var loaded = new Dictionary<string, ProblemSpec>(StringComparer.OrdinalIgnoreCase);

        foreach (var file in Directory.EnumerateFiles(problemsPath, "*.yaml").OrderBy(path => path, StringComparer.Ordinal))
        {
            using var reader = File.OpenText(file);
            var problems = deserializer.Deserialize<List<ProblemSpec>>(reader)
                ?? throw new InvalidDataException($"No problems were found in {file}.");

            foreach (var problem in problems)
            {
                if (!loaded.TryAdd(problem.Id, problem))
                {
                    throw new InvalidDataException($"Duplicate problem id '{problem.Id}' in {file}.");
                }
            }
        }

        if (loaded.Count == 0)
        {
            throw new InvalidDataException($"No YAML problems were found in {problemsPath}.");
        }

        _problems = new ReadOnlyDictionary<string, ProblemSpec>(loaded);
    }

    public IReadOnlyList<ProblemSummaryDto> GetAll() =>
        _problems.Values
            .OrderBy(problem => problem.Difficulty)
            .ThenBy(problem => problem.Section)
            .ThenBy(problem => problem.Title)
            .Select(problem => new ProblemSummaryDto(
                problem.Id, problem.Schema, problem.Section, problem.Difficulty, problem.Title))
            .ToList();

    public ProblemSpec? Find(string id) =>
        _problems.TryGetValue(id, out var problem) ? problem : null;

    public ProblemDetailDto? GetDetail(string id)
    {
        var problem = Find(id);
        return problem is null
            ? null
            : new ProblemDetailDto(
                problem.Id, problem.Schema, problem.Section, problem.Difficulty, problem.Title, problem.Prompt);
    }
}
