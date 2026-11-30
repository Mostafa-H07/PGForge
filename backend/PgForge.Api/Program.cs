using PgForge.Api.Services;

// Send SQL to PostgreSQL verbatim. Without this, Npgsql splits commands on ';' client-side; with it,
// the server itself refuses multi-statement input, and error positions match the submitted text.
AppContext.SetSwitch("Npgsql.EnableSqlRewriting", false);

var builder = WebApplication.CreateBuilder(args);

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>();
if (allowedOrigins is null or { Length: 0 })
{
    allowedOrigins = ["http://localhost:5173"];
}

builder.Services.AddControllers();
builder.Services.AddProblemDetails();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
        policy.WithOrigins(allowedOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod());
});

builder.Services.AddSingleton<ProblemCatalogService>();
builder.Services.AddSingleton<SandboxRunnerService>();
builder.Services.AddSingleton<ReferenceResultCache>();
builder.Services.AddHostedService(services => services.GetRequiredService<ReferenceResultCache>());
builder.Services.AddScoped<SqlGraderService>();

var app = builder.Build();

app.UseExceptionHandler();
app.UseCors("Frontend");

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.MapControllers();

app.Run();
