import './savings-guide.css';

export function SavingsGuide({ hasStarted, onPlan }: { hasStarted: boolean; onPlan: () => void }) {
  return (
    <section className="savings-guide" aria-labelledby="savings-guide-title">
      <header className="savings-guide-header">
        <h1 id="savings-guide-title">Налоги и ИИС-3</h1>
        <p>Как работают инвестиционный счёт, облигации и налоговые вычеты.</p>
        <p className="savings-guide-note">
          План показывает выплаты из собственных накоплений. Инвестиционная доходность, налоги на
          инвестиции, комиссии и вычеты в эти суммы не входят.
        </p>
      </header>

      <section className="savings-guide-section" aria-labelledby="savings-guide-bonds">
        <h2 id="savings-guide-bonds">Что можно купить на ИИС-3</h2>
        <p>
          ОФЗ считают одними из самых надёжных облигаций в рублях. Покупая ОФЗ, вы даёте деньги в
          долг государству. Оно обязуется платить проценты и вернуть долг в дату погашения.
        </p>
        <p>
          У ОФЗ-ИН сумму, которую вернут в конце срока, пересчитывают по официальной инфляции. Это
          помогает защитить накопления от роста цен. Если продать облигацию раньше срока, можно
          получить меньше, чем за неё заплатили. На итоговую сумму также влияют налоги и комиссии.
        </p>
        <p>
          <a
            href="https://fincult.info/article/obligatsii-chto-eto-takoe-i-kak-na-nikh-zarabotat/"
            target="_blank"
            rel="noreferrer"
            aria-label="Как работают облигации на Финкульте Банка России (новая вкладка)"
          >
            Как работают облигации на Финкульте Банка России
          </a>
        </p>
      </section>

      <section className="savings-guide-section" aria-labelledby="savings-guide-tax">
        <h2 id="savings-guide-tax">Доход на руки и налог с инвестиций</h2>
        <p>
          Для расчёта бюджета укажите доход на руки, после налога на доходы физических лиц (НДФЛ).
          Из этой суммы мы вычитаем расходы и получаем остаток на взносы.
        </p>
        <p>
          Облигации могут приносить купоны. Это выплаты от компании или государства. Чтобы оценить,
          сколько денег будет доступно, учитывайте НДФЛ с инвестиционного дохода, комиссии и правила
          вывода со счёта.{' '}
          <a
            href="https://fincult.info/article/kakie-nalogi-platit-investor/"
            target="_blank"
            rel="noreferrer"
            aria-label="Как облагаются налогом инвестиции (новая вкладка)"
          >
            Как облагаются налогом инвестиции
          </a>
        </p>
        <div className="savings-guide-example">
          <h3>Пример расчёта чистого купона</h3>
          <p>
            Если начислили 1&nbsp;000&nbsp;₽, удержали 130&nbsp;₽ налога и потратили 20&nbsp;₽ на
            комиссии, останется <strong>850&nbsp;₽</strong>. Здесь налог и комиссия заданы для
            примера.
          </p>
        </div>
      </section>

      <section className="savings-guide-section" aria-labelledby="savings-guide-benefits">
        <h2 id="savings-guide-benefits">Какие вычеты даёт ИИС-3</h2>
        <p>
          ИИС-3 означает «индивидуальный инвестиционный счёт третьего типа». На него вносят деньги и
          покупают ценные бумаги. За взносы можно каждый год возвращать часть уже уплаченного
          подоходного налога. Счёт нужно держать открытым минимальный срок, чтобы сохранить льготу.
        </p>
        <div className="savings-guide-benefits">
          <div>
            <h3>На взносы</h3>
            <p>
              Можно вернуть часть уплаченного НДФЛ. Для взносов за себя вычет считают с суммы до
              400&nbsp;000&nbsp;₽ в год. Это общий лимит для ИИС-3 и других подходящих программ
              долгосрочных сбережений.
            </p>
          </div>
          <div>
            <h3>На прибыль</h3>
            <p>
              При закрытии счёта после минимального срока можно уменьшить прибыль от операций, с
              которой платят НДФЛ. Вычет покрывает такую прибыль в пределах 30&nbsp;млн&nbsp;₽ по
              всем подходящим счетам, закрытым в одном году.
            </p>
          </div>
        </div>
        <div className="savings-guide-example">
          <h3>Пример возврата по взносам</h3>
          <p>
            <strong>100&nbsp;000&nbsp;₽ × 13% = 13&nbsp;000&nbsp;₽</strong>
          </p>
          <p>
            Например, вы внесли 100 000 ₽ на ИИС за год. Если эта сумма входит в годовой лимит и вы
            заплатили с доходов по ставке 13% хотя бы 13 000 ₽ налога, можно вернуть 13 000 ₽.
          </p>
        </div>
        <p>
          <a
            href="https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/nalog_vichet/long_term_savings/"
            target="_blank"
            rel="noreferrer"
            aria-label="Условия вычетов на сайте ФНС (новая вкладка)"
          >
            Условия вычетов на сайте ФНС
          </a>
        </p>
      </section>

      <section className="savings-guide-section" aria-labelledby="savings-guide-access">
        <h2 id="savings-guide-access">Когда можно забрать деньги</h2>
        <p>
          Чтобы снять деньги с ИИС-3, обычно нужно закрыть счёт. Минимальный срок для сохранения
          льгот зависит от года заключения договора.
        </p>
        <dl className="savings-guide-terms">
          <div>
            <dt>Открыт в 2026 году</dt>
            <dd>5 лет</dd>
          </div>
          <div>
            <dt>Открыт в 2027 году</dt>
            <dd>6 лет</dd>
          </div>
        </dl>
        <p>
          При досрочном закрытии без перевода всех активов на другой ИИС обычно теряется вычет на
          прибыль, а полученный вычет на взносы придётся вернуть с пенями. Пока счёт открыт, купоны
          по облигациям поступают на ИИС-3 и остаются на нём. Учитывайте срок доступа к деньгам при
          планировании выплат.
        </p>
        <p>
          <a
            href="https://fincult.info/article/chto-takoe-iis-3/"
            target="_blank"
            rel="noreferrer"
            aria-label="Правила ИИС-3 на Финкульте Банка России (новая вкладка)"
          >
            Правила ИИС-3 на Финкульте Банка России
          </a>
        </p>
      </section>

      <div className="savings-guide-actions">
        <p>Правила проверены в декабре 2026 года.</p>
        <button type="button" className="action" onClick={onPlan}>
          {hasStarted ? 'Вернуться к плану' : 'Составить свой план'}
        </button>
      </div>
    </section>
  );
}
