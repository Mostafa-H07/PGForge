namespace PgForge.Api.Services;

public enum SandboxFailure
{
    /// <summary>PostgreSQL rejected the query.</summary>
    Query,

    /// <summary>The query hit the server-side or client-side time limit.</summary>
    Timeout,

    /// <summary>The sandbox database could not be reached or failed unexpectedly.</summary>
    Unavailable,
}

/// <summary>A sandbox failure whose <see cref="Exception.Message"/> is safe to show to learners.</summary>
public sealed class SandboxQueryException(
    SandboxFailure failure,
    string message,
    int? position = null,
    Exception? innerException = null) : Exception(message, innerException)
{
    public SandboxFailure Failure { get; } = failure;

    /// <summary>1-based offset into the submitted SQL, in UTF-16 code units (what the editor uses).</summary>
    public int? Position { get; } = position;
}
