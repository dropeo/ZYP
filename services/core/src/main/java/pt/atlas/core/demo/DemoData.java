package pt.atlas.core.demo;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import pt.atlas.core.account.Account;
import pt.atlas.core.account.AccountRepository;
import pt.atlas.core.common.Iban;
import pt.atlas.core.customer.Customer;
import pt.atlas.core.customer.CustomerRepository;
import pt.atlas.core.ledger.LedgerService;
import pt.atlas.core.ledger.LedgerService.Leg;
import pt.atlas.core.transfer.Transfer;
import pt.atlas.core.transfer.TransferRepository;
import pt.atlas.core.transfer.TransferService;

/**
 * Cria clientes e seis meses de movimentos (vencimentos, débitos diretos, compras com cartão e
 * transferências) quando a base de dados está vazia. Tudo passa pelo razão, por isso os saldos
 * resultantes respeitam as mesmas invariantes que as operações reais.
 */
@Component
@ConditionalOnProperty(name = "atlas.demo-data", havingValue = "true")
public class DemoData implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoData.class);
    private static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

    public static final String CARD_NETWORK = "CARD_NETWORK";
    public static final String CASH = "CASH";

    private record Merchant(String name, int min, int max, int perMonth) {
    }

    private static final List<Merchant> MERCHANTS = List.of(
            new Merchant("Continente", 18, 95, 4),
            new Merchant("Pingo Doce", 6, 42, 4),
            new Merchant("Galp", 35, 70, 2),
            new Merchant("Uber", 6, 19, 2),
            new Merchant("Bolt Food", 12, 29, 2),
            new Merchant("Farmácia Central", 5, 32, 1),
            new Merchant("Mercado do Bolhão", 8, 36, 2),
            new Merchant("Livraria Lello", 12, 40, 1));

    private record Booking(Instant at, Runnable action) {
    }

    private final CustomerRepository customers;
    private final AccountRepository accounts;
    private final LedgerService ledger;
    private final TransferRepository transfers;
    private final TransferService transferService;
    private final TransactionTemplate tx;
    private final Clock clock;

    public DemoData(CustomerRepository customers, AccountRepository accounts, LedgerService ledger,
                    TransferRepository transfers, TransferService transferService, TransactionTemplate tx,
                    Clock clock) {
        this.customers = customers;
        this.accounts = accounts;
        this.ledger = ledger;
        this.transfers = transfers;
        this.transferService = transferService;
        this.tx = tx;
        this.clock = clock;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (customers.count() > 0) {
            return;
        }
        tx.executeWithoutResult(status -> seed());
        log.info("Dados de demonstração criados");
    }

    void seed() {
        Random random = new Random(7);
        Account sepa = accounts.openSystemAccount(TransferService.SEPA_CLEARING, "Compensação SEPA",
                Iban.portuguese(AccountRepository.BANK_CODE, "0000", "00000000001"));
        Account cards = accounts.openSystemAccount(CARD_NETWORK, "Rede de cartões",
                Iban.portuguese(AccountRepository.BANK_CODE, "0000", "00000000002"));
        Account cash = accounts.openSystemAccount(CASH, "Caixa",
                Iban.portuguese(AccountRepository.BANK_CODE, "0000", "00000000003"));

        Customer ana = customers.create("ana", "Ana Sofia Ribeiro", "245871236");
        Customer bruno = customers.create("bruno", "Bruno Miguel Costa", "231904587");
        Customer carla = customers.create("carla", "Carla Matos", "268113402");
        Account anaCurrent = accounts.openCustomerAccount(ana.id(), "Conta à ordem", "CURRENT");
        Account anaSavings = accounts.openCustomerAccount(ana.id(), "Poupança", "SAVINGS");
        Account brunoCurrent = accounts.openCustomerAccount(bruno.id(), "Conta à ordem", "CURRENT");
        Account carlaCurrent = accounts.openCustomerAccount(carla.id(), "Conta à ordem", "CURRENT");

        LocalDate today = LocalDate.now(clock.withZone(LISBON));
        LocalDate start = today.withDayOfMonth(1).minusMonths(5);
        List<Booking> plan = new ArrayList<>();

        plan.add(at(start.minusDays(1), 9, () -> deposit(cash, anaCurrent, "1800.00", start)));
        plan.add(at(start.minusDays(1), 9, () -> deposit(cash, anaSavings, "7500.00", start)));
        plan.add(at(start.minusDays(1), 9, () -> deposit(cash, brunoCurrent, "1400.00", start)));
        plan.add(at(start.minusDays(1), 9, () -> deposit(cash, carlaCurrent, "2100.00", start)));

        for (LocalDate month = start; !month.isAfter(today); month = month.plusMonths(1)) {
            LocalDate m = month;
            salary(plan, m.withDayOfMonth(Math.min(25, m.lengthOfMonth())), sepa, anaCurrent, "2450.00", "Lumen Software, Lda");
            salary(plan, m.withDayOfMonth(Math.min(24, m.lengthOfMonth())), sepa, brunoCurrent, "1620.00", "Clínica da Boavista");
            salary(plan, m.withDayOfMonth(Math.min(23, m.lengthOfMonth())), sepa, carlaCurrent, "1890.00", "Escola Garrett");

            debit(plan, m.withDayOfMonth(2), sepa, anaCurrent, "Renda", "Imobiliária Foz", money(850));
            debit(plan, m.withDayOfMonth(3), sepa, brunoCurrent, "Renda", "Casa Ribeira, Lda", money(620));
            for (Account acc : List.of(anaCurrent, brunoCurrent, carlaCurrent)) {
                debit(plan, m.withDayOfMonth(8), sepa, acc, "Débito direto", "EDP Comercial", money(38 + random.nextInt(40)));
                debit(plan, m.withDayOfMonth(12), sepa, acc, "Débito direto", "MEO", new BigDecimal("39.99"));
                for (Merchant merchant : MERCHANTS) {
                    for (int i = 0; i < merchant.perMonth(); i++) {
                        LocalDate day = m.withDayOfMonth(1 + random.nextInt(m.lengthOfMonth()));
                        BigDecimal amount = BigDecimal.valueOf(merchant.min() * 100L
                                + random.nextInt((merchant.max() - merchant.min()) * 100), 2);
                        plan.add(at(day, 10 + random.nextInt(11), () -> card(cards, acc, merchant.name(), amount)));
                    }
                }
            }
            plan.add(at(m.withDayOfMonth(Math.min(26, m.lengthOfMonth())), 9,
                    () -> transfer(ana, anaCurrent, anaSavings, "Ana Sofia Ribeiro", money(300), "Poupança do mês", m)));
            plan.add(at(m.withDayOfMonth(14), 21,
                    () -> transfer(bruno, brunoCurrent, anaCurrent, "Ana Sofia Ribeiro",
                            money(18 + random.nextInt(30)), "Jantar de grupo", m)));
            plan.add(at(m.withDayOfMonth(19), 13,
                    () -> transfer(ana, anaCurrent, carlaCurrent, "Carla Matos",
                            money(15 + random.nextInt(40)), "Prenda partilhada", m)));
        }

        Instant now = clock.instant();
        plan.stream()
                .filter(b -> b.at().isBefore(now))
                .sorted(Comparator.comparing(Booking::at))
                .forEach(b -> b.action().run());
        bookingTime.remove();

        // Uma transferência acima do habitual para um IBAN novo fica à espera de análise no backoffice.
        transferService.create(ana, new TransferService.Request(anaCurrent.id(), "DE89 3704 0044 0532 0130 00",
                "Autohaus Weber GmbH", new BigDecimal("2400.00"), "Sinal de automóvel"), "demo-" + UUID.randomUUID());
    }

    private final ThreadLocal<Instant> bookingTime = new ThreadLocal<>();

    private Booking at(LocalDate day, int hour, Runnable action) {
        Instant instant = day.atTime(LocalTime.of(hour, new Random(day.toEpochDay() * 31 + hour).nextInt(60)))
                .atZone(LISBON).toInstant();
        return new Booking(instant, () -> {
            bookingTime.set(instant);
            action.run();
        });
    }

    private void salary(List<Booking> plan, LocalDate day, Account sepa, Account to, String amount, String employer) {
        plan.add(at(day, 8, () -> post("SEPA_IN", "Vencimento", sepa, to, new BigDecimal(amount), employer)));
    }

    private void debit(List<Booking> plan, LocalDate day, Account sepa, Account from, String what, String creditor,
                       BigDecimal amount) {
        plan.add(at(day, 7, () -> {
            if (accounts.get(from.id()).canPay(amount)) {
                post("DIRECT_DEBIT", what + " · " + creditor, from, sepa, amount, creditor);
            }
        }));
    }

    private void card(Account network, Account from, String merchant, BigDecimal amount) {
        if (accounts.get(from.id()).canPay(amount)) {
            post("CARD", "Compra com cartão", from, network, amount, merchant);
        }
    }

    private void deposit(Account cash, Account to, String amount, LocalDate day) {
        post("DEPOSIT", "Depósito de abertura", cash, to, new BigDecimal(amount), "Balcão Porto · Aliados");
    }

    private void transfer(Customer from, Account source, Account destination, String beneficiary, BigDecimal amount,
                          String description, LocalDate month) {
        if (!accounts.get(source.id()).canPay(amount)) {
            return;
        }
        String payer = from.fullName();
        UUID entry = ledger.post("TRANSFER", description, bookingTime.get(), List.of(
                new Leg(source.id(), amount.negate(), beneficiary),
                new Leg(destination.id(), amount, payer)));
        transfers.insert(new Transfer(UUID.randomUUID(), from.id(), source.id(), destination.iban(), destination.id(),
                beneficiary, amount, description, Transfer.COMPLETED, List.of(), entry,
                OffsetDateTime.ofInstant(bookingTime.get(), LISBON), null, null, null));
    }

    /** Lançamento simples de uma conta para outra: sai de "from", entra em "to". */
    private void post(String kind, String description, Account from, Account to, BigDecimal amount, String counterparty) {
        ledger.post(kind, description, bookingTime.get(), List.of(
                new Leg(from.id(), amount.negate(), counterparty),
                new Leg(to.id(), amount, counterparty)));
    }

    private static BigDecimal money(int euros) {
        return BigDecimal.valueOf(euros).setScale(2, RoundingMode.UNNECESSARY);
    }
}
