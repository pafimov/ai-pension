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
          <h1 id="landing-title">Сколько откладывать к&nbsp;пенсии?</h1>
          <p>
            Укажите желаемую доплату к пенсии, накопления и срок. Вы увидите, сколько нужно накопить
            и каким должен быть ежемесячный взнос.
          </p>
          <div className="landing-actions">
            <button type="button" className="action" onClick={onStart}>
              {hasStarted ? 'Продолжить план' : 'Составить свой план'}
            </button>
            <span>Без регистрации</span>
          </div>
        </div>

        <figure className="landing-example">
          <figcaption className="example-caption">Пример расчёта</figcaption>
          <div className="example-income">
            <span>Желаемая доплата</span>
            <p>
              <strong>30&nbsp;000&nbsp;₽</strong> в месяц
            </p>
          </div>

          <div className="example-timeline">
            <p className="visually-hidden">
              С 35 до 60 лет накопление, с 60 до 80 лет выплаты из накоплений.
            </p>
            <div className="example-timeline-labels" aria-hidden="true">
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
            <div className="example-timeline-ages" aria-hidden="true">
              <span>35 лет</span>
              <span>60 лет</span>
              <span>80 лет</span>
            </div>
          </div>

          <dl className="example-metrics">
            <div>
              <dt>Капитал для цели</dt>
              <dd>7,2 млн ₽</dd>
            </div>
            <div>
              <dt>Прогноз накоплений</dt>
              <dd>5 млн ₽</dd>
            </div>
          </dl>
          <p className="example-assumptions">
            Начальные накопления 500&nbsp;000&nbsp;₽, взнос 15&nbsp;000&nbsp;₽ в месяц. В этом
            примере доходность 0%, цены неизменны.
          </p>
        </figure>
      </section>

      <section className="landing-guide" aria-labelledby="guide-title">
        <h2 id="guide-title">Как это работает</h2>
        <ol className="guide-grid">
          <li>
            <h3>Определите цель</h3>
            <p>Выберите, когда начать выплаты и сколько получать из личных накоплений.</p>
          </li>
          <li>
            <h3>Укажите свои возможности</h3>
            <p>Внесите сумму уже накопленного и посильный взнос.</p>
          </li>
          <li>
            <h3>Посмотрите план</h3>
            <p>Сравните прогноз с целью. При необходимости измените взнос или срок.</p>
          </li>
        </ol>
        <button type="button" className="text-button guide-link" onClick={onGuide}>
          Налоги и ИИС-3
        </button>
      </section>
    </>
  );
}
