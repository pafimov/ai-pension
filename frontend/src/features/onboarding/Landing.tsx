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
          <h1 id="landing-title">Рассчитайте личную пенсию</h1>
          <p>
            Узнайте, сколько сможете получать из своих накоплений отдельно от государственной пенсии
            и какой ежемесячный взнос нужен для вашей цели.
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
            <span>Цель личной пенсии</span>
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
              <dt>Накопится при таком взносе</dt>
              <dd>5 млн ₽</dd>
            </div>
          </dl>
          <p className="example-assumptions">
            Уже накоплено 500&nbsp;000&nbsp;₽, взнос 15&nbsp;000&nbsp;₽ в месяц. Суммы в сегодняшних
            ценах, без дохода от вложений.
          </p>
        </figure>
      </section>

      <section className="landing-guide" aria-labelledby="guide-title">
        <h2 id="guide-title">Как это работает</h2>
        <ol className="guide-grid">
          <li>
            <h3>Определите цель</h3>
            <p>Укажите желаемую пенсию из накоплений, месяц начала и срок выплат.</p>
          </li>
          <li>
            <h3>Укажите свои возможности</h3>
            <p>Введите текущие накопления и сумму, которую готовы откладывать каждый месяц.</p>
          </li>
          <li>
            <h3>Посмотрите план</h3>
            <p>
              Сравните расчётную выплату с целью и проверьте, как на неё повлияет взнос или срок.
            </p>
          </li>
        </ol>

        <div className="landing-explainer">
          <section aria-labelledby="landing-calculation-title">
            <h3 id="landing-calculation-title">Как проверить расчёт</h3>
            <p>
              Мы прибавляем к накоплениям все взносы и делим итог на число месяцев выплат. В примере
              выше 500&nbsp;000&nbsp;₽ и 300 взносов по 15&nbsp;000&nbsp;₽ дают 5 млн&nbsp;₽. Если
              распределить их на 20 лет, получится 20&nbsp;833,33&nbsp;₽ в месяц. Для цели
              30&nbsp;000&nbsp;₽ умножаем эту сумму на 240 месяцев и получаем 7,2 млн&nbsp;₽.
            </p>
            <p>
              Суммы можно сравнить с вашими расходами сегодня. Для этой оценки считаем, что цены
              остаются прежними. Доход от вложений в расчёт не входит. На экране результата можно
              сверить формулы и остаток на выбранную дату.
            </p>
          </section>
          <section aria-labelledby="landing-investing-title">
            <h3 id="landing-investing-title">Что такое ИИС-3 и ОФЗ</h3>
            <p>
              Через индивидуальный инвестиционный счёт третьего типа (ИИС-3) можно купить ценные
              бумаги. При соблюдении условий доступны налоговые вычеты. Облигации федерального займа
              (ОФЗ) выпускает государство. Покупая их, вы даёте государству деньги в долг и
              получаете проценты по условиям выпуска.
            </p>
            <p>
              У ОФЗ-ИН сумму, которую государство вернёт при погашении, индексируют по росту
              потребительских цен. Это помогает снизить риск инфляции. Цена облигации при продаже до
              погашения зависит от рынка. Здесь доступен расчёт, а счёт открывается и пополняется
              отдельно.
            </p>
            <button type="button" className="text-button guide-link" onClick={onGuide}>
              Налоги и ИИС-3
            </button>
          </section>
        </div>
      </section>
    </>
  );
}
