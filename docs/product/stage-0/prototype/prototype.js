"use strict";

const demo = window.PENSION_DEMO;
const byId = (id) => document.getElementById(id);
const setText = (id, value) => { byId(id).textContent = value; };
const screens = [...document.querySelectorAll(".screen")];
const choiceOrder = ["15000.00", "18500.00", "22333.34", "25000.00", "0.00"];
const choices = new Map(demo.choices.map((choice) => [choice.key, choice]));
const monthFormatter = new Intl.DateTimeFormat("ru-RU", { month: "long", timeZone: "UTC" });
const monthYearFormatter = new Intl.DateTimeFormat("ru-RU", {
  month: "long", year: "numeric", timeZone: "UTC",
});

let choiceKey = choiceOrder[0];
let savedChoice = null;
let resultMonth = demo.accumulation_months;
const visit = crypto.randomUUID();
const directCalendar = location.hash === "#calendar";
let view = { visit, name: directCalendar ? "result" : "home", scenario: "base" };

function money(amount) {
  const [whole, cents] = amount.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f")
    + (cents === "00" ? "" : "," + cents) + "\u00a0₽";
}

function monthName(value) {
  return monthFormatter.format(new Date(value + "T00:00:00Z"));
}

function monthAndYear(value) {
  return monthYearFormatter.format(new Date(value + "T00:00:00Z")).replace(/\sг\.$/, "");
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function renderOptions() {
  const inputs = byId("amounts");
  for (const key of choiceOrder) {
    const label = element("label");
    const radio = element("input");
    radio.type = "radio";
    radio.name = "contribution";
    radio.value = key;
    radio.checked = key === choiceKey;
    label.append(radio, element("span", "", money(choices.get(key).contribution)));
    inputs.append(label);
  }
}

function syncOptions() {
  for (const input of document.querySelectorAll('input[name="contribution"]')) {
    input.checked = input.value === choiceKey;
  }
}

const chartTemplate = byId("money-flow-chart-template").content.firstElementChild;
function chartElement(tag, attributes) {
  const node = document.createElementNS(chartTemplate.namespaceURI, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

const dateAmounts = [
  ["Остаток", "capital"],
  ["Всего внесено", "contributed"],
  ["Всего выплачено", "paid"],
];

function renderDateTable(points) {
  const details = element("details", "money-flow-table");
  const scroll = element("div", "table-wrap");
  const table = element("table");
  table.setAttribute("aria-label", "Накопления по контрольным датам");
  const header = table.createTHead().insertRow();
  for (const label of ["Дата", ...dateAmounts.map(([title]) => title)]) {
    const column = element("th", "", label);
    column.scope = "col";
    header.append(column);
  }
  const body = table.createTBody();
  for (const point of points) {
    const row = body.insertRow();
    const date = element("th", "", monthAndYear(point.at));
    date.scope = "row";
    row.append(date);
    for (const [, field] of dateAmounts) row.insertCell().textContent = money(point[field]);
  }
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", "Таблица сумм по датам");
  scroll.append(table);
  details.append(element("summary", "", "Все контрольные даты"), scroll);
  return details;
}

function renderDateExplorer(points, markPoint) {
  const explorer = element("div", "money-flow-explorer");
  const control = element("div", "money-flow-control");
  const label = element("label", "", "Контрольная дата");
  label.htmlFor = "result-date";
  const select = element("select");
  select.id = "result-date";
  const hint = element("p", "support", "Суммы на начало выбранного месяца.");
  hint.id = "result-date-hint";
  select.setAttribute("aria-describedby", hint.id);
  for (const point of points) {
    const option = element("option", "", monthAndYear(point.at));
    option.value = String(point.months_elapsed);
    select.append(option);
  }
  const dateControls = element("div", "money-flow-date-controls");
  const previous = element("button", "secondary", "‹");
  const next = element("button", "secondary", "›");
  previous.type = next.type = "button";
  previous.setAttribute("aria-label", "Предыдущая дата");
  next.setAttribute("aria-label", "Следующая дата");
  dateControls.append(select, previous, next);
  control.append(label, dateControls, hint);

  const inspection = element("div", "money-flow-inspection");
  inspection.setAttribute("aria-live", "polite");
  inspection.setAttribute("aria-atomic", "true");
  const amounts = element("dl");
  const values = dateAmounts.map(([title]) => {
    const row = element("div");
    const value = element("dd");
    row.append(element("dt", "", title), value);
    amounts.append(row);
    return value;
  });
  const note = element("p", "support");
  inspection.append(amounts, note);

  let pointIndex = Math.max(0, points.findIndex((point) => point.months_elapsed === resultMonth));
  function showPoint(index) {
    const point = points[index];
    if (!point) return;
    pointIndex = index;
    resultMonth = point.months_elapsed;
    select.value = String(resultMonth);
    previous.setAttribute("aria-disabled", String(index === 0));
    next.setAttribute("aria-disabled", String(index === points.length - 1));
    for (const [index, [, field]] of dateAmounts.entries()) {
      values[index].textContent = money(point[field]);
    }
    note.textContent = index === points.length - 1
      ? point.capital === "0.00"
        ? "Все выплаты завершились."
        : "Все выплаты завершились. Остаток связан с округлением выплат до копейки."
      : resultMonth === demo.accumulation_months
        ? "Начало выплат. Первая выплата ещё впереди."
        : "";
    note.hidden = note.textContent === "";
    markPoint(point);
  }

  select.addEventListener("change", () => showPoint(select.selectedIndex));
  previous.addEventListener("click", () => showPoint(pointIndex - 1));
  next.addEventListener("click", () => showPoint(pointIndex + 1));
  showPoint(pointIndex);
  explorer.append(control, inspection);
  return explorer;
}

function renderMoneyPath(figure, choice) {
  const preview = choice.preview;
  const path = preview.money_path;
  const isResult = figure.id === "result-money-path";
  const first = path.points[0];
  const peak = path.points.find((point) => point.months_elapsed === demo.accumulation_months);
  const last = path.points[path.points.length - 1];
  const title = element("h2", "", "Что будет с накоплениями");
  title.id = figure.id + "-title";
  figure.setAttribute("aria-labelledby", title.id);
  const caption = element("figcaption");
  caption.append(title, element("p", "", isResult
    ? "До начала выплат взносы пополняют накопления. Потом из них каждый месяц выплачивается личная пенсия."
    : "До начала выплат вы пополняете капитал взносами. Затем в течение 20 лет получаете "
      + money(preview.projected_monthly_income) + " в месяц из этой суммы. Капитал уменьшается."));

  // The server provides money values and normalized heights. Only display
  // coordinates are computed here, on one common timeline and height scale.
  const width = 720;
  const top = 7;
  const bottom = 173;
  const x = (point) => width * point.months_elapsed / last.months_elapsed;
  const y = (point) => bottom - (bottom - top) * point.capital_height_bps / 10000;
  const coordinate = (point) => x(point).toFixed(2) + "," + y(point).toFixed(2);
  const divide = x(peak).toFixed(2);
  const svg = chartTemplate.cloneNode(false);
  svg.append(
    chartElement("line", { class: "flow-gridline", x1: 0, x2: width, y1: top, y2: top }),
    chartElement("line", { class: "flow-gridline", x1: 0, x2: width, y1: bottom, y2: bottom })
  );
  const parts = [
    { points: path.points.filter((point) => point.months_elapsed <= demo.accumulation_months), phase: "saving" },
    { points: path.points.filter((point) => point.months_elapsed >= demo.accumulation_months), phase: "payout" },
  ];
  for (const { points, phase } of parts) {
    const line = points.map(coordinate).join(" ");
    const area = x(points[0]).toFixed(2) + "," + bottom + " "
      + line + " " + x(points[points.length - 1]).toFixed(2) + "," + bottom;
    svg.append(chartElement("polygon", {
      class: "flow-area flow-" + phase,
      points: area,
    }));
    svg.append(chartElement("polyline", {
      class: "flow-line flow-" + phase,
      points: line,
      "data-phase": phase,
      "vector-effect": "non-scaling-stroke",
    }));
  }
  svg.append(chartElement("line", {
    class: "flow-divider", x1: divide, x2: divide, y1: top, y2: bottom,
    "vector-effect": "non-scaling-stroke",
  }));
  for (const point of [first, peak, last]) {
    svg.append(chartElement("circle", {
      class: "flow-point",
      cx: x(point).toFixed(2),
      cy: y(point).toFixed(2),
      r: "3.5",
      "vector-effect": "non-scaling-stroke",
    }));
  }

  const plot = element("div", "money-flow-plot");
  plot.setAttribute("aria-hidden", "true");
  const phases = element("div", "money-flow-phases");
  phases.append(
    element("span", "flow-saving-label", "25 лет · Взносы"),
    element("span", "flow-payout-label", "20 лет · Выплаты")
  );
  const scale = element("div", "money-flow-scale");
  scale.append(element("span", "", money(peak.capital)), element("span", "", "0 ₽"));
  const dates = element("div", "money-flow-dates");
  dates.append(
    element("span", "", first.at.slice(0, 4)),
    element("strong", "", peak.at.slice(0, 4)),
    element("span", "", last.at.slice(0, 4))
  );
  plot.append(phases, scale, svg, dates);

  const checkpoints = element("dl", "money-flow-checkpoints");
  const facts = [
    {
      label: "Уже накоплено",
      point: first,
      value: first.capital,
      note: "На начало примера.",
    },
    {
      label: "К началу выплат",
      point: peak,
      value: peak.capital,
      note: "Добавлено взносами " + money(path.total_contributions) + ".",
    },
    isResult ? {
      label: "Пенсия из накоплений",
      value: preview.projected_monthly_income,
      note: "В месяц в течение 20 лет.",
    } : {
      label: "После последней выплаты",
      point: last,
      value: path.remaining_capital,
      note: "Всего выплачено " + money(path.total_payouts) + ".",
    },
  ];
  for (const fact of facts) {
    const row = element("div", "money-flow-checkpoint");
    row.append(element("dt", "", fact.label), element("dd", "money-flow-amount", money(fact.value)));
    if (fact.point) row.append(element("dd", "money-flow-date", monthAndYear(fact.point.at)));
    row.append(element("dd", "money-flow-note", fact.note));
    checkpoints.append(row);
  }
  if (isResult) {
    const guide = chartElement("line", { class: "flow-selected-line", y1: top, y2: bottom });
    const marker = chartElement("circle", { class: "flow-selected-point", r: "4.5" });
    svg.append(guide, marker);
    const explorer = renderDateExplorer(path.points, (point) => {
      const month = x(point).toFixed(2);
      guide.setAttribute("x1", month);
      guide.setAttribute("x2", month);
      marker.setAttribute("cx", month);
      marker.setAttribute("cy", y(point).toFixed(2));
    });
    figure.replaceChildren(caption, plot, checkpoints, explorer, renderDateTable(path.points));
    return;
  }
  const rounding = path.remaining_capital === "0.00"
    ? "После последней выплаты накопления будут израсходованы."
    : "Остаток получился из-за округления ежемесячной выплаты вниз до копейки.";
  figure.replaceChildren(
    caption,
    plot,
    checkpoints,
    element("p", "support", rounding + " Доход от инвестиций и рост цен в расчёте не учтены.")
  );
}

function renderResult() {
  const choice = choices.get(choiceKey);
  const preview = choice.preview;
  const hasGap = preview.capital_shortfall !== "0.00";

  setText("result-income", money(preview.projected_monthly_income));
  setText("result-start", monthAndYear(demo.payout_start));
  setText("result-target", money(demo.target));
  setText("result-project", money(preview.projected_capital));
  setText("result-required", money(preview.required_capital));
  setText("result-needed", money(preview.required_monthly_contribution));
  setText("result-current", money(choice.contribution));
  byId("result-progress").value = Math.min(100, preview.capital_progress_percent);
  byId("result-progress").setAttribute("aria-label", "Покрытие цели: " + Math.min(100, preview.capital_progress_percent) + "%");

  setText("result-status", hasGap
    ? "К началу выплат не хватает " + money(preview.capital_shortfall) + "."
    : "При этом взносе накоплений хватает на выбранную пенсию.");
  setText("result-explanation", hasGap
    ? "До цели не хватает " + money(preview.monthly_income_shortfall) + " в месяц."
    : "При этом взносе цель достигнута.");
  byId("save-plan").className = hasGap ? "quiet" : "primary";
  byId("result").querySelector('[data-go="contribution"]').className = hasGap ? "primary" : "secondary";

  renderMoneyPath(byId("result-money-path"), choice);
}

function renderYears(calendar, selectedYear) {
  const bars = calendar.years.map((year, index) => {
    const column = element("div", "year");
    if (year.year === selectedYear) column.classList.add("selected");
    column.setAttribute("role", "img");
    column.setAttribute("aria-label", year.year + ": покрыто " + year.covered_months + " месяцев из 12");
    const meter = element("div", "year-meter");
    meter.setAttribute("aria-hidden", "true");
    for (const month of year.months) {
      meter.append(element("div", month.shortfall === "0.00" ? "month-segment" : "month-segment missed"));
    }
    const showLabel = index === 0 || index === calendar.years.length - 1 || index % 4 === 3;
    const label = element("span", "year-label", showLabel ? String(year.year) : "");
    column.append(meter, label);
    return column;
  });
  byId("calendar-years").replaceChildren(...bars);
}

function renderMonthRows(year) {
  setText("detail-year", String(year.year));
  setText("year-summary", "Покрыто " + year.covered_months + " из 12 месяцев.");
  const rows = year.months.map((month) => {
    const row = element("tr");
    const header = element("th", "", monthName(month.month));
    header.scope = "row";
    row.append(header);
    for (const field of ["net_coupon", "reserve_used", "payout", "shortfall", "ending_reserve", "principal"]) {
      const cell = element("td", "", money(month[field]));
      if (field === "shortfall" && month[field] !== "0.00") cell.className = "deficit";
      row.append(cell);
    }
    return row;
  });
  byId("month-rows").replaceChildren(...rows);
}

function renderCalendar() {
  const choice = choices.get(choiceKey).bond;
  const stressed = view.scenario === "stress";
  const calendar = demo.bond[stressed ? "stress" : "base"];
  const firstYear = calendar.years[0].year;
  const yearSelect = byId("year-select");
  const selectedYear = Number(yearSelect.value) || firstYear;

  setText("bond-required", money(choice.required_capital));
  setText("bond-reserve", money(demo.bond.opening_reserve));
  setText("bond-condition", choice.capital_shortfall === "0.00"
    ? "При выбранном взносе этого капитала в модели хватает."
    : "При выбранном взносе до этого капитала не хватает " + money(choice.capital_shortfall) + ".");
  setText("coverage", calendar.covered_months + " из " + demo.payout_months + " месяцев");
  setText("calendar-status", stressed
    ? "Купон в марте пропущен. В апреле денег из резерва хватает только на часть выплаты, в мае резерв пуст. С июня выплаты восстановлены."
    : "Резерв закрывает месяцы между купонами. По всем 20 годам выплаты покрыты.");
  setText("first-deficit", calendar.first_deficit_month ? monthAndYear(calendar.first_deficit_month) : "Нехватки нет");
  setText("max-deficit", money(calendar.max_monthly_shortfall));
  setText("terminal-capital", money(calendar.terminal_capital));
  for (const option of document.querySelectorAll('input[name="scenario"]')) {
    option.checked = option.value === view.scenario;
  }
  renderYears(calendar, selectedYear);
  const year = calendar.years.find((item) => item.year === selectedYear) ?? calendar.years[0];
  renderMonthRows(year);
}

function renderAccount() {
  const saved = choices.get(savedChoice);
  setText("account-contribution", money(saved.contribution));
  setText("account-capital", money(saved.preview.projected_capital));
  setText("account-income", money(saved.preview.projected_monthly_income));
  renderMoneyPath(byId("account-money-path"), saved);
}

function display(nextView) {
  const returnFromCalendar = view.name === "calendar" && nextView.name === "result";
  view = nextView;
  if (view.name === "account" && savedChoice === null) {
    view = { visit, name: "home", scenario: "base" };
    history.replaceState(view, "");
  }

  if (view.name === "result") renderResult();
  if (view.name === "calendar") renderCalendar();
  if (view.name === "account") renderAccount();

  const target = byId(view.name);
  for (const screen of screens) screen.hidden = screen !== target;
  const heading = target.querySelector("h1");
  document.title = heading.textContent + " · Личная пенсия";
  if (returnFromCalendar) {
    byId("result").querySelector(".calendar-link").focus();
    return;
  }
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function show(name) {
  if (view.name === name) return;
  const nextView = { visit, name, scenario: "base" };
  history.pushState(nextView, "", name === "calendar" ? "#calendar" : location.pathname + location.search);
  display(nextView);
}

function openSavedScreen(name) {
  choiceKey = savedChoice;
  syncOptions();
  show(name);
}

history.scrollRestoration = "manual";
history.replaceState(view, "", directCalendar ? location.pathname + location.search : "");
document.querySelector(".skip").addEventListener("click", (event) => {
  event.preventDefault();
  byId("content").focus();
});
window.addEventListener("popstate", ({ state }) => {
  if (state?.visit === visit && screens.some((screen) => screen.id === state.name)) {
    display(state);
  } else {
    view = { visit, name: "home", scenario: "base" };
    history.replaceState(view, "");
    display(view);
  }
});

for (const control of document.querySelectorAll("[data-go]")) {
  control.addEventListener("click", (event) => {
    if (control instanceof HTMLAnchorElement) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
    }
    show(control.dataset.go);
  });
}
for (const button of document.querySelectorAll("[data-back]")) {
  button.addEventListener("click", () => history.back());
}

renderOptions();
for (const year of demo.bond.base.years) {
  const option = element("option", "", String(year.year));
  option.value = String(year.year);
  byId("year-select").append(option);
}

byId("contribution-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const selected = document.querySelector('input[name="contribution"]:checked');
  choiceKey = selected.value;
  show("result");
});
for (const option of document.querySelectorAll('input[name="scenario"]')) {
  option.addEventListener("change", () => {
    view = { ...view, scenario: option.value };
    history.replaceState(view, "");
    renderCalendar();
  });
}
byId("year-select").addEventListener("change", renderCalendar);
byId("save-plan").addEventListener("click", () => {
  savedChoice = choiceKey;
  byId("open-account").hidden = false;
  show("account");
});
byId("account-result").addEventListener("click", () => openSavedScreen("result"));
byId("account-calendar").addEventListener("click", () => openSavedScreen("calendar"));
byId("qa-controls").hidden = new URLSearchParams(location.search).get("qa") !== "1";
if (directCalendar) show("calendar");
