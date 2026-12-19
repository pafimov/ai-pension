import './landing.css';

export function Landing({
  onStart,
  hasStarted,
  onGuide,
}: {
  onStart: () => void;
  hasStarted: boolean;
  onGuide: () => void;
}) {
  return (
    <>
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-copy">
          <h1 id="landing-title">Личная пенсия в сегодняшних рублях</h1>
          <p>
            Узнайте, сколько сможете получать из своих накоплений отдельно от государственной пенсии
            и какой взнос нужен для вашей цели.
          </p>
          <div className="landing-basis">
            <h2>Что заложено в расчёт</h2>
            <p>
              Базовый сценарий предполагает, что накопления сохраняют покупательную способность. Для
              этого доход от вложений после налогов и комиссий должен покрывать инфляцию. Расчёт
              использует ваши суммы и сроки.
            </p>
          </div>
          <div className="landing-actions">
            <button type="button" className="action" onClick={onStart}>
              {hasStarted ? 'Продолжить план' : 'Составить свой план'}
            </button>
            <span>Без регистрации и переводов</span>
          </div>
        </div>

        <figure className="landing-example" aria-labelledby="landing-example-title">
          <figcaption className="example-caption" id="landing-example-title">
            Учебный пример
          </figcaption>
          <div className="example-income">
            <span>Расчётная личная пенсия</span>
            <p>
              <strong>20&nbsp;833,33&nbsp;₽</strong> в месяц
            </p>
          </div>

          <div className="example-timeline">
            <div className="example-timeline-labels">
              <div>
                <span>Накопление</span>
                <strong>25 лет</strong>
              </div>
              <div>
                <span>Выплаты</span>
                <strong>20 лет</strong>
              </div>
            </div>
            <div className="example-timeline-track" aria-hidden="true">
              <span />
              <span />
            </div>
          </div>

          <dl className="example-metrics">
            <div>
              <dt>Уже накоплено</dt>
              <dd>500&nbsp;000&nbsp;₽</dd>
            </div>
            <div>
              <dt>Взнос в месяц</dt>
              <dd>15&nbsp;000&nbsp;₽</dd>
            </div>
            <div>
              <dt>Желаемая пенсия в месяц</dt>
              <dd>30&nbsp;000&nbsp;₽</dd>
            </div>
            <div>
              <dt>Взнос для цели в месяц</dt>
              <dd>22&nbsp;333,34&nbsp;₽</dd>
            </div>
          </dl>
          <a className="landing-link" href="#landing-calculation-title">
            Посмотреть, как получились цифры
          </a>
        </figure>
      </section>

      <section className="landing-guide" aria-labelledby="guide-title">
        <h2 id="guide-title">Как это работает</h2>
        <div className="landing-explainer">
          <section aria-labelledby="landing-calculation-title">
            <h3 id="landing-calculation-title" tabIndex={-1}>
              Как проверить расчёт
            </h3>
            <dl className="landing-formulas">
              <div>
                <dt>Сколько накопится</dt>
                <dd>
                  <span>500 000 ₽ + 300 взносов по 15 000 ₽</span>
                  <strong>5 000 000 ₽</strong>
                </dd>
              </div>
              <div>
                <dt>Сколько получится получать</dt>
                <dd>
                  <span>5 000 000 ₽ ÷ 240 месяцев</span>
                  <strong>20 833,33 ₽ в месяц</strong>
                </dd>
              </div>
              <div>
                <dt>Какой взнос нужен для цели</dt>
                <dd>
                  <span>(30 000 ₽ × 240 месяцев − 500 000 ₽) ÷ 300 месяцев</span>
                  <strong>22 333,34 ₽ в месяц</strong>
                </dd>
              </div>
            </dl>
            <p>
              Выплату округляем вниз до копейки. Взнос для цели округляем вверх. В результате можно
              сверить формулы и остаток на контрольных датах.
            </p>
          </section>
          <div className="landing-method">
            <section aria-labelledby="landing-inflation-title">
              <h3 id="landing-inflation-title">Что значат сегодняшние рубли</h3>
              <p>
                30 000 ₽ в сегодняшних рублях означают то, что можно купить на 30 000 ₽ сейчас.
                Расчёт ведётся в сегодняшних ценах на весь срок. При росте цен тот же результат в
                покупательной способности получится, если чистый доход от вложений каждый месяц
                ровно компенсирует рост цен, а фактические взносы и выплаты растут вместе с ценами.
              </p>
            </section>
            <section aria-labelledby="landing-data-title">
              <h3 id="landing-data-title">Что происходит с данными</h3>
              <p>
                Для расчёта достаточно сумм и сроков. Сервер возвращает результат в открытую
                вкладку. Параметры цели появляются в кабинете после входа и выбора сохранения.
              </p>
            </section>
          </div>
        </div>
      </section>

      <section
        className="landing-guide landing-investing"
        aria-labelledby="landing-investing-title"
      >
        <div className="landing-investing-intro">
          <h2 id="landing-investing-title">Куда можно вложить накопления</h2>
          <p>
            Планируем добавить переход к открытию ИИС-3 в Т‑Инвестициях. После открытия вы сможете
            разрешить «Личной пенсии» показывать данные счёта в вашем плане.
          </p>
        </div>
        <div className="landing-explainer">
          <section aria-labelledby="landing-bonds-title">
            <h3 id="landing-bonds-title">ОФЗ и защита от инфляции</h3>
            <p>
              Покупая ОФЗ, вы даёте деньги в долг государству. Поэтому ОФЗ считают одними из самых
              надёжных облигаций в рублях.
            </p>
            <p>
              У ОФЗ-ИН сумму, которую вернут в конце срока, пересчитывают по официальной инфляции.
              Это помогает защитить накопления от роста цен. Если продать облигацию раньше срока,
              можно получить меньше, чем за неё заплатили.
            </p>
            <a
              className="landing-link"
              href="https://fincult.info/article/obligatsii-chto-eto-takoe-i-kak-na-nikh-zarabotat/"
              target="_blank"
              rel="noreferrer"
              aria-label="Об облигациях на Финкульте Банка России (новая вкладка)"
            >
              Об облигациях на Финкульте Банка России
            </a>
          </section>
          <section aria-labelledby="landing-account-title">
            <h3 id="landing-account-title">ИИС-3 помогает вернуть часть налога</h3>
            <p>
              Пополняете ИИС-3 и платите налог с дохода, например с зарплаты? Можно вернуть часть
              этого налога. Возврат за взносы можно оформлять каждый год.
            </p>
            <p>
              Чтобы сохранить льготу, держите счёт минимум <strong>5 лет</strong>, если открыли его
              в 2026 году. Для счёта, открытого в 2027 году, минимум <strong>6 лет</strong>.
            </p>
            <button type="button" className="text-button guide-link" onClick={onGuide}>
              Подробнее про ИИС-3
            </button>
          </section>
        </div>
      </section>
    </>
  );
}
