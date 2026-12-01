using ControlFinance.API.Models;
using ControlFinance.API.Services;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace ControlFinance.API.Data;

public class AppDbContext : DbContext, IDataProtectionKeyContext
{
    private readonly IEncryptionService _encryption;

    public AppDbContext(DbContextOptions<AppDbContext> options, IEncryptionService encryption) : base(options)
    {
        _encryption = encryption;
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<BankAccount> BankAccounts => Set<BankAccount>();
    public DbSet<BankBalanceObservation> BankBalanceObservations => Set<BankBalanceObservation>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Transaction> Transactions => Set<Transaction>();
    public DbSet<PolpIntegration> PolpIntegrations => Set<PolpIntegration>();
    public DbSet<PolpApiCooldown> PolpApiCooldowns => Set<PolpApiCooldown>();
    public DbSet<PolpCircuitState> PolpCircuitStates => Set<PolpCircuitState>();
    public DbSet<InvestmentSyncSchedule> InvestmentSyncSchedules => Set<InvestmentSyncSchedule>();
    public DbSet<PolpInvestmentAuthorization> PolpInvestmentAuthorizations => Set<PolpInvestmentAuthorization>();
    public DbSet<ImportedInvestment> ImportedInvestments => Set<ImportedInvestment>();
    public DbSet<InvestmentContract> InvestmentContracts => Set<InvestmentContract>();
    public DbSet<InvestmentPosition> InvestmentPositions => Set<InvestmentPosition>();
    public DbSet<InvestmentPositionObservation> InvestmentPositionObservations => Set<InvestmentPositionObservation>();
    public DbSet<InvestmentMovement> InvestmentMovements => Set<InvestmentMovement>();
    public DbSet<ImportedReservedBalance> ImportedReservedBalances => Set<ImportedReservedBalance>();
    public DbSet<ReservedBalanceObservation> ReservedBalanceObservations => Set<ReservedBalanceObservation>();
    public DbSet<InvestmentSyncState> InvestmentSyncStates => Set<InvestmentSyncState>();
    public DbSet<RevokedToken> RevokedTokens => Set<RevokedToken>();
    public DbSet<RecurrenceDecision> RecurrenceDecisions => Set<RecurrenceDecision>();
    public DbSet<ConsentRecord> ConsentRecords => Set<ConsentRecord>();
    public DbSet<PendingProviderDeletion> PendingProviderDeletions => Set<PendingProviderDeletion>();
    public DbSet<AccessLogEntry> AccessLogs => Set<AccessLogEntry>();
    public DbSet<PolpWebhookEvent> PolpWebhookEvents => Set<PolpWebhookEvent>();
    public DbSet<RemovedPolpResource> RemovedPolpResources => Set<RemovedPolpResource>();
    public DbSet<EmergencyReserve> EmergencyReserves => Set<EmergencyReserve>();
    public DbSet<SavingsGoal> SavingsGoals => Set<SavingsGoal>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<PlanningAllocation> PlanningAllocations => Set<PlanningAllocation>();
    public DbSet<InvestmentRateProfile> InvestmentRateProfiles => Set<InvestmentRateProfile>();
    public DbSet<LoanContract> LoanContracts => Set<LoanContract>();
    public DbSet<EmployeePaymentMethod> EmployeePaymentMethods => Set<EmployeePaymentMethod>();
    public DbSet<SupplierPaymentMethod> SupplierPaymentMethods => Set<SupplierPaymentMethod>();
    public DbSet<EmployeePaymentMark> EmployeePaymentMarks => Set<EmployeePaymentMark>();
    public DbSet<PayeePaymentMarkEvent> PayeePaymentMarkEvents => Set<PayeePaymentMarkEvent>();
    public DbSet<PayrollObligation> PayrollObligations => Set<PayrollObligation>();
    public DbSet<PayrollObligationEvent> PayrollObligationEvents => Set<PayrollObligationEvent>();
    public DbSet<CashClosing> CashClosings => Set<CashClosing>();
    public DbSet<CashClosingItem> CashClosingItems => Set<CashClosingItem>();
    public DbSet<UserDataVersion> UserDataVersions => Set<UserDataVersion>();
    public DbSet<Microsoft.AspNetCore.DataProtection.EntityFrameworkCore.DataProtectionKey> DataProtectionKeys => Set<Microsoft.AspNetCore.DataProtection.EntityFrameworkCore.DataProtectionKey>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // Conversores usados nas colunas que guardam dados sensíveis criptografados (AES-GCM).
        // A conversão é transparente: o resto do código sempre lê/escreve o valor em texto puro.
        var textConverter = new ValueConverter<string, string>(
            v => _encryption.Encrypt(v),
            v => _encryption.Decrypt(v));

        // Mesma criptografia do textConverter acima, mas nula-segura: BankAccount.Number (ao
        // contrário de User.Document) é opcional de verdade — nem toda conta sincronizada manda
        // um número, e Encrypt/Decrypt não aceitam null.
        var nullableTextConverter = new ValueConverter<string?, string?>(
            v => v == null ? null : _encryption.Encrypt(v),
            v => v == null ? null : _encryption.Decrypt(v));

        var decimalConverter = new ValueConverter<decimal, string>(
            v => _encryption.EncryptDecimal(v),
            v => _encryption.DecryptDecimal(v));

        // Nula-segura, mesmo motivo do nullableTextConverter: os campos de cartão em BankAccount
        // (CreditLimit/UsedLimit/CurrentInvoiceAmount) só existem quando a Polp manda esse dado
        // (ou o usuário completa manualmente) — a maioria das contas nunca vai ter valor aqui.
        var nullableDecimalConverter = new ValueConverter<decimal?, string?>(
            v => v == null ? null : _encryption.EncryptDecimal(v.Value),
            v => v == null ? null : _encryption.DecryptDecimal(v));

        modelBuilder.Entity<User>(e =>
        {
            e.HasKey(u => u.Id);
            e.Property(u => u.Name).IsRequired().HasMaxLength(100);
            e.Property(u => u.Email).IsRequired().HasMaxLength(150);
            e.HasIndex(u => u.Email).IsUnique();
            // A rotina diária de inatividade busca só quem está perto dos 3 anos, sem varrer Users.
            e.HasIndex(u => u.LastActivityAt);
            // Document (legado) é o CPF/CNPJ cifrado de forma recuperável. Não é mais gravado
            // (ver User.Document); fica nulável só até PrivacyBackfill zerar as linhas antigas e
            // a coluna ser removida. Busca/unicidade sempre usaram DocumentHash.
            e.Property(u => u.Document).HasConversion(nullableTextConverter);
            e.Property(u => u.DocumentHash).IsRequired().HasMaxLength(100);
            e.HasIndex(u => u.DocumentHash).IsUnique();
            e.Property(u => u.DocumentType).HasMaxLength(4);
            e.Property(u => u.DueRemindersEnabled).HasDefaultValue(true);
            e.Property(u => u.TimeZone).IsRequired().HasMaxLength(64).HasDefaultValue(UserClock.DefaultTimeZoneId);
            // Sem HasMaxLength: o texto cifrado é maior que o original; o limite de cada campo fica em UserAddress/UserPhone.
            e.Property(u => u.Phone).HasConversion(nullableTextConverter).HasColumnName("PhoneEncrypted");
            e.Property(u => u.AddressPostalCode).HasConversion(nullableTextConverter).HasColumnName("AddressPostalCodeEncrypted");
            e.Property(u => u.AddressStreet).HasConversion(nullableTextConverter).HasColumnName("AddressStreetEncrypted");
            e.Property(u => u.AddressNumber).HasConversion(nullableTextConverter).HasColumnName("AddressNumberEncrypted");
            e.Property(u => u.AddressComplement).HasConversion(nullableTextConverter).HasColumnName("AddressComplementEncrypted");
            e.Property(u => u.AddressDistrict).HasConversion(nullableTextConverter).HasColumnName("AddressDistrictEncrypted");
            e.Property(u => u.AddressCity).HasConversion(nullableTextConverter).HasColumnName("AddressCityEncrypted");
            e.Property(u => u.AddressState).HasConversion(nullableTextConverter).HasColumnName("AddressStateEncrypted");

            e.Property(u => u.PasswordHash).IsRequired();
        });

        modelBuilder.Entity<BankAccount>(e =>
        {
            e.HasKey(b => b.Id);
            e.Property(b => b.Name).IsRequired().HasMaxLength(100);
            e.Property(b => b.Balance).HasConversion(nullableDecimalConverter).HasColumnName("BalanceEncrypted");
            e.HasIndex(b => b.UserId);
            e.HasIndex(b => new { b.UserId, b.IsActive });
            e.HasIndex(b => b.UserId, "IX_BankAccounts_UserId_Default").IsUnique().HasFilter("\"IsDefault\"");
            e.Property(b => b.Ownership).HasConversion<string>();
            // Number é dado sensível (mesmo nível de CPF/CNPJ), criptografado com o mesmo
            // conversor de User.Document. PolpAccountType/Subtype são só rótulos categóricos
            // ("BANK", "CREDIT"), ficam em texto puro, mesmo tratamento de BankCode.
            e.Property(b => b.Number).HasConversion(nullableTextConverter).HasColumnName("NumberEncrypted");
            e.Property(b => b.PolpOriginalName).HasConversion(nullableTextConverter).HasColumnName("PolpOriginalNameEncrypted");
            e.Property(b => b.PolpRecurringsJson).HasConversion(nullableTextConverter).HasColumnName("PolpRecurringsEncrypted");
            // Campos de cartão (só preenchidos quando esta conta é reconhecida como cartão de
            // crédito): CreditLimit/UsedLimit/CurrentInvoiceAmount são valor monetário, mesmo
            // tratamento de Balance. ClosingDay/DueDay/InvoiceDueDate não são segredo, texto puro.
            e.Property(b => b.CreditLimit).HasConversion(nullableDecimalConverter).HasColumnName("CreditLimitEncrypted");
            e.Property(b => b.UsedLimit).HasConversion(nullableDecimalConverter).HasColumnName("UsedLimitEncrypted");
            e.Property(b => b.AvailableLimit).HasConversion(nullableDecimalConverter).HasColumnName("AvailableLimitEncrypted");
            e.Property(b => b.CurrentInvoiceAmount).HasConversion(nullableDecimalConverter).HasColumnName("CurrentInvoiceAmountEncrypted");
            e.HasOne(b => b.User)
             .WithMany()
             .HasForeignKey(b => b.UserId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // Fora da linha de Users: o incremento no fim de cada sync não disputa o lock da linha do usuário.
        modelBuilder.Entity<UserDataVersion>(e =>
        {
            e.HasKey(x => x.UserId);
            e.Property(x => x.UserId).ValueGeneratedNever();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BankBalanceObservation>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Balance).HasConversion(decimalConverter).HasColumnName("BalanceEncrypted");
            e.HasIndex(x => new { x.UserId, x.BankAccountId, x.ObservedAt }).IsUnique();
            e.HasOne<BankAccount>().WithMany().HasForeignKey(x => x.BankAccountId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Category>(e =>
        {
            e.HasKey(c => c.Id);
            e.Property(c => c.Name).IsRequired().HasMaxLength(80);
            e.HasOne(c => c.User)
             .WithMany()
             .HasForeignKey(c => c.UserId)
             .OnDelete(DeleteBehavior.Cascade);

            // Fecha a corrida que ResolveCategoryIdAsync (PolpSyncService) já sabe recuperar de:
            // duas execuções de sync concorrentes não conseguem mais criar duas categorias com o
            // mesmo nome pro mesmo usuário: a segunda leva 23505, e o catch já tratado busca a
            // que a primeira criou. ATENÇÃO AO APLICAR EM PRODUÇÃO: só depois de rodar a limpeza
            // dos 4 pares de categoria duplicada já existentes (ver plano da Fase C). A migration
            // desta constraint FALHA (Postgres não cria índice único sobre dado que já o viola)
            // se rodar antes da limpeza.
            e.HasIndex(c => new { c.UserId, c.Name }).IsUnique();
        });

        modelBuilder.Entity<Transaction>(e =>
        {
            e.HasKey(t => t.Id);
            // Name traz descrição do lançamento, nome de estabelecimento e, em transferências, o
            // nome da contraparte (dado pessoal de terceiro): cifrado em repouso como Amount.
            // Isso tira a busca/ordenação por nome do SQL (o ciphertext não é comparável): o
            // relatório faz essas duas em memória, sobre o mesmo teto de linhas que já usava pra
            // ordenar por valor. Nulável no banco só durante a transição: linhas antigas ainda
            // estão em texto puro na coluna "Name" (shadow property LegacyName) até
            // PrivacyBackfill cifrá-las e zerar a coluna antiga.
            e.Property(t => t.Name).HasConversion(textConverter).HasColumnName("NameEncrypted").IsRequired(false);
            e.Property<string?>("LegacyName").HasColumnName("Name").HasMaxLength(150);
            e.Property(t => t.Amount).HasConversion(decimalConverter).HasColumnName("AmountEncrypted");
            e.Property(t => t.Type).HasConversion<string>();
            e.Property(t => t.Status).HasConversion<string>();
            e.Property(t => t.PolpMovementKind).HasConversion<string>().HasMaxLength(20);
            e.Property(t => t.BankDescription).HasConversion(nullableTextConverter).HasColumnName("BankDescriptionEncrypted");
            e.Property(t => t.CounterpartyName).HasConversion(nullableTextConverter).HasColumnName("CounterpartyNameEncrypted");
            e.Property(t => t.CounterpartyAlias).HasConversion(nullableTextConverter).HasColumnName("CounterpartyAliasEncrypted");
            e.Property(t => t.CounterpartyCnpj).HasConversion(nullableTextConverter).HasColumnName("CounterpartyCnpjEncrypted");
            e.Property(t => t.CounterpartyPersonType).HasMaxLength(20);
            e.Property(t => t.CounterpartyCpfHash).HasMaxLength(120);
            e.Property(t => t.CounterpartyAccountHash).HasMaxLength(120);
            e.Property(t => t.CounterpartyAccount).HasConversion(nullableTextConverter).HasColumnName("CounterpartyAccountEncrypted");
            e.Property(t => t.CardNumber).HasConversion(nullableTextConverter).HasColumnName("CardNumberEncrypted");
            e.Property(t => t.OriginalAmount).HasConversion(nullableDecimalConverter).HasColumnName("OriginalAmountEncrypted");
            e.Property(t => t.BankOperationType).HasMaxLength(40);
            e.Property(t => t.TaxAuthority).HasMaxLength(10);
            e.Property(t => t.CounterpartyBankCode).HasMaxLength(8);
            e.Property(t => t.OriginalCurrency).HasMaxLength(3);
            e.Property(t => t.BillMonth).HasMaxLength(7);
            // O banco já tem InstallmentNumber/InstallmentCount criadas fora das migrations.
            e.Property(t => t.InstallmentNumber).HasColumnName("BankInstallmentNumber");
            e.Property(t => t.InstallmentTotal).HasColumnName("BankInstallmentTotal");
            e.HasOne(t => t.User)
             .WithMany()
             .HasForeignKey(t => t.UserId)
             .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(t => t.BankAccount)
             .WithMany(b => b.Transactions)
             .HasForeignKey(t => t.BankAccountId)
             .OnDelete(DeleteBehavior.SetNull);
            e.HasOne(t => t.Category)
             .WithMany(c => c.Transactions)
             .HasForeignKey(t => t.CategoryId)
             .OnDelete(DeleteBehavior.SetNull);

            // Cobre o filtro (usuário + intervalo de datas) usado no dashboard, em receitas x
            // despesas e nos relatórios: sem esse índice composto essas consultas caem num
            // scan por UserId seguido de ordenação em memória por DueDate.
            e.HasIndex(t => new { t.UserId, t.DueDate });
            e.HasIndex(t => new { t.UserId, t.BankAccountId, t.DueDate });
        });

        modelBuilder.Entity<EmergencyReserve>(e =>
        {
            e.HasKey(r => r.UserId);
            e.HasOne(r => r.User)
             .WithOne()
             .HasForeignKey<EmergencyReserve>(r => r.UserId)
             .OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(r => r.BankAccountId);
            e.HasOne<BankAccount>()
             .WithMany()
             .HasForeignKey(r => r.BankAccountId)
             .OnDelete(DeleteBehavior.SetNull);
        });

        // Índice único por recurso, não por (meta, recurso): um investimento serve a um destino só, então
        // a soma da reserva com as metas nunca passa do dinheiro que existe de fato.
        modelBuilder.Entity<PlanningAllocation>(e =>
        {
            e.HasKey(a => a.Id);
            e.HasIndex(a => a.UserId);
            e.HasIndex(a => a.GoalId);
            e.HasIndex(a => a.ImportedInvestmentId).IsUnique();
            e.HasIndex(a => a.ImportedReservedBalanceId).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(a => a.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<SavingsGoal>().WithMany().HasForeignKey(a => a.GoalId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<ImportedInvestment>().WithMany().HasForeignKey(a => a.ImportedInvestmentId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<ImportedReservedBalance>().WithMany().HasForeignKey(a => a.ImportedReservedBalanceId).OnDelete(DeleteBehavior.Cascade);
            e.ToTable(t => t.HasCheckConstraint("CK_PlanningAllocation_OneResource",
                "(\"ImportedInvestmentId\" IS NULL) <> (\"ImportedReservedBalanceId\" IS NULL)"));
        });

        modelBuilder.Entity<InvestmentRateProfile>(e =>
        {
            e.HasKey(p => p.BankAccountId);
            e.HasIndex(p => p.UserId);
            e.Property(p => p.Kind).IsRequired().HasMaxLength(20);
            e.Property(p => p.Value).HasPrecision(9, 4);
            e.HasOne<BankAccount>()
             .WithMany()
             .HasForeignKey(p => p.BankAccountId)
             .OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>()
             .WithMany()
             .HasForeignKey(p => p.UserId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // Nome da meta é digitado pelo usuário e pode revelar planos pessoais ("Tratamento", "Divórcio"…):
        // cifrado como a descrição dos parcelamentos, junto com o valor-alvo.
        modelBuilder.Entity<Employee>(e =>
        {
            e.HasKey(x => x.Id);
            // Unicidade por empresa calculada sobre hashes: CPF e chave Pix ficam cifrados e não dá
            // pra comparar o valor no banco.
            e.HasIndex(x => new { x.UserId, x.CpfHash }).IsUnique();
            e.HasIndex(x => new { x.UserId, x.Status, x.Department });
            e.Property(x => x.FullName).HasConversion(textConverter).HasColumnName("FullNameEncrypted");
            e.Property(x => x.Cpf).HasConversion(textConverter).HasColumnName("CpfEncrypted");
            e.Property(x => x.CpfHash).HasMaxLength(120);
            e.Property(x => x.Role).HasMaxLength(100);
            e.Property(x => x.Department).HasMaxLength(80);
            e.Property(x => x.EmploymentType).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.GrossSalary).HasConversion(decimalConverter).HasColumnName("GrossSalaryEncrypted");
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            // FK composta com UserId: um método nunca aponta para funcionário de outra empresa.
            e.HasMany(x => x.PaymentMethods).WithOne().HasForeignKey(x => new { x.UserId, x.EmployeeId })
                .HasPrincipalKey(x => new { x.UserId, x.Id }).OnDelete(DeleteBehavior.Cascade).HasConstraintName("FK_EmployeePaymentMethod_Employee");
        });

        modelBuilder.Entity<Supplier>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.UserId, x.DocumentHash }).IsUnique();
            e.Property(x => x.LegalName).HasConversion(textConverter).HasColumnName("LegalNameEncrypted");
            e.Property(x => x.TradeName).HasConversion(nullableTextConverter).HasColumnName("TradeNameEncrypted");
            e.Property(x => x.DocumentType).HasMaxLength(4);
            e.Property(x => x.Document).HasConversion(textConverter).HasColumnName("DocumentEncrypted");
            e.Property(x => x.DocumentHash).HasMaxLength(120);
            e.Property(x => x.Category).HasMaxLength(60);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.PaymentMethods).WithOne().HasForeignKey(x => new { x.UserId, x.SupplierId })
                .HasPrincipalKey(x => new { x.UserId, x.Id }).OnDelete(DeleteBehavior.Cascade).HasConstraintName("FK_SupplierPaymentMethod_Supplier");
        });

        // Índice único por cadastro e mês: duas gravações simultâneas nunca criam duas decisões para
        // o mesmo mês. FK composta com UserId: a marcação nunca aponta para cadastro de outra empresa.
        modelBuilder.Entity<EmployeePaymentMark>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.UserId, x.EmployeeId, x.ReferenceMonth }).IsUnique();
            e.Property(x => x.Version).IsConcurrencyToken();
            e.HasIndex(x => new { x.UserId, x.ReferenceMonth });
            e.HasOne<Employee>().WithMany().HasForeignKey(x => new { x.UserId, x.EmployeeId })
                .HasPrincipalKey(x => new { x.UserId, x.Id }).OnDelete(DeleteBehavior.Cascade).HasConstraintName("FK_EmployeePaymentMark_Employee");
        });

        // FK composta com UserId: o custo nunca aponta para funcionário de outra empresa.
        modelBuilder.Entity<PayrollObligation>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Amount).HasConversion(nullableDecimalConverter).HasColumnName("AmountEncrypted");
            e.Property(x => x.Description).HasConversion(nullableTextConverter).HasColumnName("DescriptionEncrypted");
            e.HasIndex(x => new { x.UserId, x.EmployeeId });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => new { x.UserId, x.EmployeeId })
                .HasPrincipalKey(x => new { x.UserId, x.Id }).OnDelete(DeleteBehavior.Cascade).HasConstraintName("FK_PayrollObligation_Employee");
        });

        modelBuilder.Entity<PayrollObligationEvent>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Action).HasMaxLength(20);
            e.Property(x => x.Description).HasConversion(nullableTextConverter).HasColumnName("DescriptionEncrypted");
            e.Property(x => x.Amount).HasConversion(nullableDecimalConverter).HasColumnName("AmountEncrypted");
            e.Property(x => x.PaymentAmount).HasConversion(nullableDecimalConverter).HasColumnName("PaymentAmountEncrypted");
            e.HasIndex(x => new { x.UserId, x.ObligationId, x.OccurredAt });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<PayeePaymentMarkEvent>(e =>
        {
            e.HasKey(x => x.Id);
            // Uma versão por cadastro e mês: dois eventos nunca disputam a mesma posição no histórico.
            e.HasIndex(x => new { x.UserId, x.PayeeKind, x.PayeeId, x.ReferenceMonth, x.Version }).IsUnique();
            e.Property(x => x.PayeeKind).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.PreviousStatus).HasMaxLength(20);
            e.Property(x => x.NewStatus).HasMaxLength(20);
            e.Property(x => x.BankPaidAmount).HasConversion(nullableDecimalConverter).HasColumnName("BankPaidAmountEncrypted");
            e.Property(x => x.PreviousManualAmount).HasConversion(nullableDecimalConverter).HasColumnName("PreviousManualAmountEncrypted");
            e.Property(x => x.NewManualAmount).HasConversion(nullableDecimalConverter).HasColumnName("NewManualAmountEncrypted");
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // Um fechamento vigente por dia e escopo: dois cliques simultâneos esbarram no índice, não
        // em uma checagem prévia sujeita a corrida.
        modelBuilder.Entity<CashClosing>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.UserId, x.Day, x.ScopeAccountId }).IsUnique().HasFilter("\"ReopenedAt\" IS NULL");
            e.HasIndex(x => new { x.UserId, x.Day });
            e.Property(x => x.Version).IsConcurrencyToken();
            e.Property(x => x.OpeningBalance).HasConversion(nullableDecimalConverter).HasColumnName("OpeningBalanceEncrypted");
            e.Property(x => x.Income).HasConversion(decimalConverter).HasColumnName("IncomeEncrypted");
            e.Property(x => x.Expense).HasConversion(decimalConverter).HasColumnName("ExpenseEncrypted");
            e.Property(x => x.ClosingBalance).HasConversion(nullableDecimalConverter).HasColumnName("ClosingBalanceEncrypted");
            e.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.ClosingId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CashClosingItem>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.ClosingId, x.TransactionId }).IsUnique();
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.MovementKind).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Amount).HasConversion(decimalConverter).HasColumnName("AmountEncrypted");
        });

        modelBuilder.Entity<SavingsGoal>(e =>
        {
            e.HasKey(g => g.Id);
            e.HasIndex(g => g.UserId);
            e.Property(g => g.Name).HasConversion(textConverter).HasColumnName("NameEncrypted");
            e.Property(g => g.TargetAmount).HasConversion(decimalConverter).HasColumnName("TargetAmountEncrypted");
            e.HasOne(g => g.User)
             .WithMany()
             .HasForeignKey(g => g.UserId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ConsentRecord>(e =>
        {
            e.HasKey(c => c.Id);
            e.Property(c => c.Kind).IsRequired().HasMaxLength(40);
            e.Property(c => c.Version).IsRequired().HasMaxLength(40);
            e.Property(c => c.Reference).HasMaxLength(40);
            e.HasOne(c => c.User)
             .WithMany()
             .HasForeignKey(c => c.UserId)
             .OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(c => new { c.UserId, c.Kind });
        });

        modelBuilder.Entity<PendingProviderDeletion>(e =>
        {
            e.HasKey(p => p.Id);
        });

        // O webhook da Polp chega só com o id do recurso deles (consentimento, conta ou cartão):
        // é por esses índices que ele é resolvido para o usuário sem varrer a tabela. O
        // consentimento é único por usuário porque o POST /consents já é idempotente por
        // institution_id + documents (avoidDuplicates).
        modelBuilder.Entity<PolpIntegration>(e =>
        {
            e.HasIndex(p => p.PolpIntegrationId).IsUnique();
            e.HasAlternateKey(p => new { p.UserId, p.Id });
        });
        InvestmentModelConfiguration.Configure(modelBuilder, textConverter, nullableTextConverter);

        // A mesma chave Pix não se repete na empresa (nem no mesmo funcionário); o índice parcial
        // deixa as contas para TED, que não têm hash.
        // Mesmas colunas para funcionário e fornecedor (base não mapeada).
        void ConfigurePaymentMethod<T>(Microsoft.EntityFrameworkCore.Metadata.Builders.EntityTypeBuilder<T> e) where T : PayeePaymentMethod
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.UserId, x.PixKeyHash }).IsUnique().HasFilter("\"PixKeyHash\" IS NOT NULL");
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.PixKeyType).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.PixKey).HasConversion(nullableTextConverter).HasColumnName("PixKeyEncrypted");
            e.Property(x => x.PixKeyHash).HasMaxLength(120);
            e.Property(x => x.BankCode).HasMaxLength(3);
            e.Property(x => x.Branch).HasConversion(nullableTextConverter).HasColumnName("BranchEncrypted");
            e.Property(x => x.Account).HasConversion(nullableTextConverter).HasColumnName("AccountEncrypted");
            e.Property(x => x.AccountType).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.HolderDocumentType).HasMaxLength(4);
            e.Property(x => x.HolderDocument).HasConversion(nullableTextConverter).HasColumnName("HolderDocumentEncrypted");
        }
        modelBuilder.Entity<EmployeePaymentMethod>(e =>
        {
            ConfigurePaymentMethod(e);
            e.HasIndex(x => new { x.EmployeeId, x.CreatedAt });
        });
        modelBuilder.Entity<SupplierPaymentMethod>(e =>
        {
            ConfigurePaymentMethod(e);
            e.HasIndex(x => new { x.SupplierId, x.CreatedAt });
        });

        modelBuilder.Entity<LoanContract>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasOne<PolpIntegration>().WithMany().HasForeignKey(x => new { x.UserId, x.IntegrationId })
                .HasPrincipalKey(x => new { x.UserId, x.Id }).OnDelete(DeleteBehavior.Cascade).HasConstraintName("FK_Loan_Integration");
            e.HasIndex(x => new { x.IntegrationId, x.PolpLoanId }).IsUnique();
            e.HasIndex(x => new { x.UserId, x.IntegrationId });
            e.Property(x => x.ValuesJson).HasConversion(textConverter).HasColumnName("ValuesEncrypted");
        });
        modelBuilder.Entity<PolpApiCooldown>(e =>
        {
            e.HasKey(x => x.ClientKey);
            e.Property(x => x.ClientKey).HasMaxLength(64);
        });
        modelBuilder.Entity<PolpCircuitState>(e =>
        {
            e.HasKey(x => x.Name);
            e.Property(x => x.Name).HasMaxLength(PolpCircuitState.NameMaxLength);
        });
        modelBuilder.Entity<PolpInvestmentAuthorization>(e =>
        {
            e.HasKey(a => a.Id);
            e.HasIndex(a => a.IntegrationId).IsUnique();
            e.HasIndex(a => a.PolpConsentId).IsUnique();
            e.HasOne<PolpIntegration>().WithMany().HasForeignKey(a => a.IntegrationId).OnDelete(DeleteBehavior.SetNull);
            e.Property(a => a.State).HasMaxLength(24);
            e.Property(a => a.ProviderStatus).HasMaxLength(40);
            e.Property(a => a.ExecutionStatus).HasMaxLength(40);
            e.Property(a => a.RecoveryCursor).HasConversion(nullableTextConverter).HasColumnName("RecoveryCursorEncrypted");
        });
        modelBuilder.Entity<BankAccount>(e =>
        {
            e.HasIndex(b => b.PolpAccountId);
        });

        modelBuilder.Entity<AccessLogEntry>(e =>
        {
            e.ToTable("AccessLogs");
            e.HasKey(a => a.Id);
            e.Property(a => a.Event).IsRequired().HasMaxLength(30);
            e.Property(a => a.IpAddress).HasConversion(nullableTextConverter).HasColumnName("IpAddressEncrypted");
            e.HasIndex(a => a.OccurredAt);
        });

        modelBuilder.Entity<PolpWebhookEvent>(e =>
        {
            e.HasKey(w => w.Id);
            e.Property(w => w.Event).IsRequired().HasMaxLength(PolpWebhookEvent.EventMaxLength);
            e.Property(w => w.Resource).HasMaxLength(PolpWebhookEvent.ResourceMaxLength);
            e.Property(w => w.ResourceId).HasMaxLength(PolpWebhookEvent.ResourceIdMaxLength);
            e.Property(w => w.QueryParameters).HasMaxLength(PolpWebhookEvent.QueryParametersMaxLength);
            e.Property(w => w.DedupKey).IsRequired().HasMaxLength(PolpWebhookEvent.DedupKeyMaxLength);
            e.Property(w => w.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(w => w.LastError).HasMaxLength(PolpWebhookEvent.LastErrorMaxLength);
            e.Property(w => w.OwnerKey).HasMaxLength(PolpWebhookEvent.FairKeyMaxLength);
            e.Property(w => w.SourceKey).HasMaxLength(PolpWebhookEvent.FairKeyMaxLength);
            // Dedupe só entre avisos ainda não processados: um aviso igual depois de Done precisa
            // virar linha nova, senão uma mudança real na Polp seria ignorada.
            e.HasIndex(w => w.DedupKey).IsUnique().HasFilter("\"Status\" IN ('Pending', 'Processing')");
            e.HasIndex(w => new { w.Status, w.NextAttemptAt });
            e.HasIndex(w => new { w.Status, w.Priority, w.NextAttemptAt });
            // InvestmentsController.Connections filtra por Event + ResourceId a cada carga da tela
            // de bancos; sem este índice lia a inbox inteira (retenção de 30 dias).
            e.HasIndex(w => new { w.Event, w.ResourceId });
        });

        modelBuilder.Entity<RemovedPolpResource>(e =>
        {
            e.HasKey(r => r.PolpId);
            e.Property(r => r.PolpId).ValueGeneratedNever();
        });

        modelBuilder.Entity<RevokedToken>(e =>
        {
            e.HasKey(r => r.Jti);
        });

        modelBuilder.Entity<RecurrenceDecision>(e =>
        {
            e.HasKey(r => r.Id);
            e.Property(r => r.NormalizedName).IsRequired().HasMaxLength(150);
            e.Property(r => r.Status).HasConversion<string>();
            e.Property(r => r.AssumedFrequency).HasConversion<string>();
            e.HasOne(r => r.User)
             .WithMany()
             .HasForeignKey(r => r.UserId)
             .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(r => r.BankAccount)
             .WithMany()
             .HasForeignKey(r => r.BankAccountId)
             .OnDelete(DeleteBehavior.Cascade);

            // Upsert (POST /api/recurrences/decision) depende dessa chave pra achar a linha
            // existente antes de decidir entre criar e atualizar.
            e.HasIndex(r => new { r.UserId, r.BankAccountId, r.NormalizedName }).IsUnique();
        });
    }
}
