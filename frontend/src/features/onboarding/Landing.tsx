import { formatMoney } from '../../shared/ui/amounts';
import './landing.css';

// The sample outputs are checked against the server preview in the guest browser tests.
const pensionExample = {
  accumulationYears: 25,
  payoutYears: 20,
  target: '120000',
  savings: '1200000',
  contribution: '126000',
  contributionsInTodaysRubles: '24050562.40',
  projectedCapital: '25250562.40',
  monthlyPayout: '105210.67',
  requiredContribution: '144595.38',
};

export function Landing({
  onStart,
  hasStarted,
  onGuide,
}: {
  onStart: () => void;
  hasStarted: boolean;
  onGuide: () => void;
}) {
  const { accumulationYears, payoutYears, target, savings, contribution } = pensionExample;
  const { projectedCapital, monthlyPayout, requiredContribution, contributionsInTodaysRubles } =
    pensionExample;
  const accumulationMonths = accumulationYears * 12;
  const payoutMonths = payoutYears * 12;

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
              использует <strong>инфляцию 4% в год</strong> на весь срок.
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
            Пример расчёта
          </figcaption>
          <div className="example-income">
            <span>Расчётная личная пенсия</span>
            <p>
              <strong>{formatMoney(monthlyPayout)}</strong> в месяц
            </p>
          </div>

          <div className="example-timeline">
            <div className="example-timeline-labels">
              <div>
                <span>Накопление</span>
                <strong>{accumulationYears} лет</strong>
              </div>
              <div>
                <span>Выплаты</span>
                <strong>{payoutYears} лет</strong>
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
              <dd>{formatMoney(savings)}</dd>
            </div>
            <div>
              <dt>Взнос в месяц</dt>
              <dd>{formatMoney(contribution)}</dd>
            </div>
            <div>
              <dt>Желаемая пенсия в месяц</dt>
              <dd>{formatMoney(target)}</dd>
            </div>
            <div>
              <dt>Взнос для цели в месяц</dt>
              <dd>{formatMoney(requiredContribution)}</dd>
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
                  <span>
                    {formatMoney(savings)} + {formatMoney(contributionsInTodaysRubles)} взносов в
                    сегодняшних рублях
                  </span>
                  <strong>{formatMoney(projectedCapital)}</strong>
                </dd>
              </div>
              <div>
                <dt>Сколько получится получать</dt>
                <dd>
                  <span>
                    {formatMoney(projectedCapital)} ÷ {payoutMonths} месяцев
                  </span>
                  <strong>{formatMoney(monthlyPayout)} в месяц</strong>
                </dd>
              </div>
              <div>
                <dt>Какой взнос нужен для цели</dt>
                <dd>
                  <span>
                    Взнос на {formatMoney(target)} в месяц на {payoutMonths} месяцев с учётом уже
                    накопленных {formatMoney(savings)} и инфляции
                  </span>
                  <strong>{formatMoney(requiredContribution)} в месяц</strong>
                </dd>
              </div>
            </dl>
            <p>
              Переводим {accumulationMonths} взносов по {formatMoney(contribution)} в сегодняшние
              рубли и прибавляем стартовые накопления. Выплату округляем вниз до копейки, а взнос
              для цели округляем вверх.
            </p>
          </section>
          <div className="landing-method">
            <section aria-labelledby="landing-inflation-title">
              <h3 id="landing-inflation-title">Что значат сегодняшние рубли</h3>
              <p>
                При инфляции 4% в год через 10 лет на {formatMoney('44400')} можно будет купить
                примерно столько же, сколько на {formatMoney('30000')} сегодня. По плану выплаты
                растут вместе с ценами, а ежемесячный взнос остаётся фиксированным. Расчёт
                учитывает, что с ростом цен на тот же взнос можно купить меньше.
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
            Пенсионные накопления можно вложить в государственные облигации (ОФЗ) через ИИС-3.
            ОФЗ-ИН помогают защитить накопления от роста цен.
          </p>
          <a
            className="action landing-broker-link"
            href="https://www.tbank.ru/invest/iis/"
            target="_blank"
            rel="noreferrer"
            aria-label="Открыть ИИС-3 в Т‑Инвестициях (новая вкладка)"
          >
            Открыть ИИС-3 в Т‑Инвестициях
          </a>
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
