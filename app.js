'use strict';
(() => {
  const find = selector => document.querySelector(selector);
  const list = find('#list');
  const status = find('#status');
  const speed = find('#speed');
  const scenario = find('#scenario');
  let current = schedule.stops.find(stop => stop.id === schedule.default.stop);
  let sequence = 0;
  let pending;

  function skeleton(index) {
    const card = find('#placeholder').content.firstElementChild.cloneNode(true);
    const clip = 'slots-' + index;
    const light = 'light-' + index;
    card.querySelector('clipPath').id = clip;
    card.querySelector('linearGradient').id = light;
    card.querySelector('g').setAttribute('clip-path', 'url(#' + clip + ')');
    card.querySelector('.shine').setAttribute('fill', 'url(#' + light + ')');
    return card;
  }

  function trip(row,index) {
    const card = find('#trip').content.firstElementChild.cloneNode(true);
    card.classList.add('color-'+index);
    const pick=card.querySelector('.choose');
    pick.setAttribute('aria-label','查看班次详情 '+row.route+' '+row.to+' '+row.time);
    pick.addEventListener('click',()=>dial.enter(index));
    card.querySelector('.route').textContent = row.route;
    card.querySelector('h3').textContent = row.to;
    card.querySelector('p').textContent = row.bay + ' 号站台';
    card.querySelector('time').textContent = row.time;
    return card;
  }

  function notice(failed) {
    const box = document.createElement('div');
    box.className = 'notice';
    const title = document.createElement('h3');
    const detail = document.createElement('p');
    title.textContent = failed ? '查询失败' : '暂无班次';
    detail.textContent = failed ? '模拟响应失败，请重试本次查询。' : '当前时段没有发车计划。';
    box.append(title, detail);
    if (failed) {
      const retry = document.createElement('button');
      retry.textContent = '重试';
      retry.addEventListener('click', () => {
        find('#reload').focus({ preventScroll: true });
        query(1);
      });
      box.append(retry);
    }
    return box;
  }

  // Read-only lifecycle events make late deliveries observable without exposing trip data.
  function trace(phase, request) {
    const {id, stop, ms, outcome} = request;
    window.dispatchEvent(new CustomEvent('timetable', {
      detail: {id, stop: stop.id, ms, outcome, phase}
    }));
  }

  // The provider still finishes after client cancellation, as a remote service might.
  // Abort removes the listener immediately. A sequence guard also protects the commit.
  function simulate(request, signal, receive) {
    const channel = new EventTarget();
    channel.addEventListener('response', receive, { once:true, signal });
    signal.addEventListener('abort', () => trace('cancel', request), { once:true });
    trace('start', request);
    setTimeout(() => {
      trace('return', request);
      channel.dispatchEvent(new Event('response'));
      if (signal.aborted) trace('discard', request);
    }, request.ms);
  }

  function query(attempt = 0) {
    pending?.abort();
    pending = new AbortController();
    const request = {
      id: ++sequence, stop: current,
      ms: schedule.delayMs[speed.value],
      outcome: schedule.responses[scenario.value][attempt]
    };
    const {signal} = pending;
    for (const button of find('#stops').children) {
      button.setAttribute('aria-pressed', String(button.dataset.stop === current.id));
    }
    dial.state('loading');
    find('#station-code').textContent=current.id;
    find('#name').textContent = current.name;
    list.setAttribute('aria-busy', 'true');
    status.textContent = '查询中…';
    list.replaceChildren(...current.trips.map((_, index) => skeleton(index)));

    simulate(request, signal, () => {
      if (signal.aborted || sequence !== request.id) return;
      const {stop, outcome} = request;
      pending = null;
      if (outcome === 'ok') {
        list.replaceChildren(...stop.trips.map(trip));
        dial.show(stop.trips);
        status.textContent = stop.trips.length + ' 个班次';
      } else {
        const failed = outcome === 'error';
        list.replaceChildren(notice(failed));
        dial.state(outcome);
        status.textContent = failed ? '未能加载' : '0 个班次';
      }
      list.setAttribute('aria-busy', 'false');
      trace('commit', request);
    });
  }

  for (const stop of schedule.stops) {
    const button = document.createElement('button');
    button.dataset.stop = stop.id;
    const marker = document.createElement('b');
    marker.textContent = stop.id;
    const label=document.createElement('span');
    label.textContent=stop.name;
    button.append(marker,label);
    button.addEventListener('click', () => { current = stop; query(); });
    find('#stops').append(button);
  }
  for (const [value, label] of Object.entries({ fast:'快', medium:'中', slow:'慢' })) {
    speed.add(new Option(label + ' · ' + schedule.delayMs[value] / 1000 + ' 秒', value));
  }
  speed.value = schedule.default.speed;
  scenario.value = schedule.default.scenario;
  scenario.addEventListener('change', () => query());
  find('#reload').addEventListener('click', () => query());
  query();
})();
