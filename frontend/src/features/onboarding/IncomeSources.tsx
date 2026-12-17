export function IncomeSources() {
  return (
    <>
      <p className="step-description">
        Оцените расходы на месяц и вычтите доходы, которые будут к началу выплат. Остаток можно
        покрывать из накоплений.
      </p>
      <div className="income-sources">
        <div>
          <h2>Страховая пенсия</h2>
          <p>
            У страховой пенсии свои условия и дата назначения. Ориентир по её размеру можно
            посмотреть в Социальном фонде.
          </p>
          <a
            href="https://sfr.gov.ru/grazhdanam/pensionnoe_obespechenie/strahovaya_pensiya_po_starosti/opredelenie_razmera/"
            target="_blank"
            rel="noreferrer"
            aria-label="Как узнать свою пенсию в СФР (новая вкладка)"
          >
            Как узнать свою пенсию в СФР ↗
          </a>
        </div>
        <div>
          <h2>Выплаты из своих накоплений</h2>
          <p>
            Если вам нужно 50 000 ₽ в месяц, а из других источников будет поступать 30 000 ₽,
            заложите в план 20 000 ₽ в месяц из накоплений.
          </p>
        </div>
      </div>
      <p className="calculation-note">
        Если личные выплаты начнутся раньше страховой пенсии, учтите расходы на этот период. Цель
        можно поменять после расчёта.
      </p>
    </>
  );
}
