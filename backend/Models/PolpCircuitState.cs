namespace ControlFinance.API.Models;

public class PolpCircuitState
{
    public const int NameMaxLength = 32;

    public string Name { get; set; } = "";
    public int ConsecutiveFailures { get; set; }
    public DateTime? OpenUntil { get; set; }
    public DateTime? ProbeUntil { get; set; }
}
