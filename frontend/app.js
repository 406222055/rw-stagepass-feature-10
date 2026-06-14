const state = {
  dashboard: null,
  statusFilter: 'all',
  pendingAction: null
};

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 0
});

const elements = {
  refreshBtn: document.querySelector('#refreshBtn'),
  venueSelect: document.querySelector('#venueSelect'),
  statusFilter: document.querySelector('#statusFilter'),
  performanceForm: document.querySelector('#performanceForm'),
  formMessage: document.querySelector('#formMessage'),
  performanceList: document.querySelector('#performanceList'),
  orderList: document.querySelector('#orderList'),
  totalPerformances: document.querySelector('#totalPerformances'),
  sellingCount: document.querySelector('#sellingCount'),
  revenue: document.querySelector('#revenue'),
  pendingCheckin: document.querySelector('#pendingCheckin'),
  actionDialog: document.querySelector('#actionDialog'),
  actionForm: document.querySelector('#actionForm'),
  dialogTitle: document.querySelector('#dialogTitle'),
  dialogBody: document.querySelector('#dialogBody'),
  dialogSubmit: document.querySelector('#dialogSubmit'),
  detailDialog: document.querySelector('#detailDialog'),
  detailTitle: document.querySelector('#detailTitle'),
  detailBody: document.querySelector('#detailBody'),
  detailCloseBtn: document.querySelector('#detailCloseBtn')
};

async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || '请求失败');
  }
  return data;
}

function formatDateTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getBadgeClass(status) {
  if (status === 'settled' || status === 'finished') return 'done';
  if (status === 'planned' || status === 'locked') return 'warning';
  return '';
}

const TIME_STATUS = {
  NORMAL: 'normal',
  UPCOMING: 'upcoming',
  ONGOING: 'ongoing',
  EXPIRED: 'expired'
};

function getTimeStatus(performance) {
  const now = new Date();
  const startAt = new Date(performance.startAt);
  const endAt = new Date(performance.endAt);
  const thirtyMinutesBefore = new Date(startAt.getTime() - 30 * 60 * 1000);

  if (now >= endAt) {
    return TIME_STATUS.EXPIRED;
  }
  if (now >= startAt) {
    return TIME_STATUS.ONGOING;
  }
  if (now >= thirtyMinutesBefore) {
    return TIME_STATUS.UPCOMING;
  }
  return TIME_STATUS.NORMAL;
}

const FINAL_STATUSES = ['finished', 'settled', 'cancelled'];

function isActiveStatus(status) {
  return !FINAL_STATUSES.includes(status);
}

function getTimeStatusInfo(performance) {
  if (!isActiveStatus(performance.status)) {
    return null;
  }

  const status = getTimeStatus(performance);
  const startAt = new Date(performance.startAt);
  const endAt = new Date(performance.endAt);
  const now = new Date();

  switch (status) {
    case TIME_STATUS.EXPIRED:
      const expiredMs = now - endAt;
      const expiredHours = Math.floor(expiredMs / (1000 * 60 * 60));
      const expiredMins = Math.floor((expiredMs % (1000 * 60 * 60)) / (1000 * 60));
      let expiredText = '演出已结束';
      if (expiredHours > 0) {
        expiredText += ` ${expiredHours}小时`;
      }
      if (expiredMins > 0 || expiredHours === 0) {
        expiredText += ` ${expiredMins}分钟`;
      }
      expiredText += '，请及时更新状态';
      return {
        status,
        label: '已过期',
        description: expiredText,
        actionText: '更新状态',
        tone: 'expired'
      };
    case TIME_STATUS.ONGOING:
      return {
        status,
        label: '进行中',
        description: '演出正在进行，请做好核销工作',
        actionText: null,
        tone: 'ongoing'
      };
    case TIME_STATUS.UPCOMING:
      const remainingMs = startAt - now;
      const remainingMins = Math.ceil(remainingMs / (1000 * 60));
      return {
        status,
        label: '即将开始',
        description: `距离开演还有约 ${remainingMins} 分钟，请准备核销`,
        actionText: null,
        tone: 'upcoming'
      };
    default:
      return null;
  }
}

function getCardTimeClass(performance) {
  if (!isActiveStatus(performance.status)) {
    return '';
  }
  const status = getTimeStatus(performance);
  if (status === TIME_STATUS.EXPIRED) return 'time-expired';
  if (status === TIME_STATUS.UPCOMING) return 'time-upcoming';
  if (status === TIME_STATUS.ONGOING) return 'time-ongoing';
  return '';
}

async function loadDashboard() {
  state.dashboard = await request('/api/dashboard');
  render();
}

function renderStats() {
  const stats = state.dashboard.stats;
  elements.totalPerformances.textContent = stats.totalPerformances;
  elements.sellingCount.textContent = stats.selling;
  elements.revenue.textContent = money.format(stats.revenue);
  elements.pendingCheckin.textContent = stats.pendingCheckin;
}

function renderVenueOptions() {
  elements.venueSelect.innerHTML = state.dashboard.venues
    .map(venue => `<option value="${venue.id}">${escapeHtml(venue.name)} · ${venue.capacity}人</option>`)
    .join('');
}

function renderStatusOptions() {
  const current = elements.statusFilter.value || 'all';
  elements.statusFilter.innerHTML = [
    '<option value="all">全部状态</option>',
    ...Object.entries(state.dashboard.statuses).map(([value, label]) => `<option value="${value}">${label}</option>`)
  ].join('');
  elements.statusFilter.value = current;
}

function getExpiredPerformancesCount(performances) {
  return performances.filter(item => {
    const timeStatus = getTimeStatus(item);
    return timeStatus === TIME_STATUS.EXPIRED && isActiveStatus(item.status);
  }).length;
}

function renderPerformances() {
  const performances = state.dashboard.performances.filter(item => {
    return state.statusFilter === 'all' || item.status === state.statusFilter;
  });

  if (!performances.length) {
    elements.performanceList.innerHTML = '<div class="empty">暂无排期</div>';
    return;
  }

  const expiredCount = getExpiredPerformancesCount(performances);
  const upcomingCount = performances.filter(item => getTimeStatus(item) === TIME_STATUS.UPCOMING).length;
  const ongoingCount = performances.filter(item => getTimeStatus(item) === TIME_STATUS.ONGOING).length;

  const summaryHtml = (expiredCount > 0 || upcomingCount > 0 || ongoingCount > 0) ? `
    <div class="time-summary-bar">
      ${expiredCount > 0 ? `
        <span class="time-summary-item time-summary-expired">
          <strong>${expiredCount}</strong> 场已过期待更新
        </span>
      ` : ''}
      ${ongoingCount > 0 ? `
        <span class="time-summary-item time-summary-ongoing">
          <strong>${ongoingCount}</strong> 场进行中
        </span>
      ` : ''}
      ${upcomingCount > 0 ? `
        <span class="time-summary-item time-summary-upcoming">
          <strong>${upcomingCount}</strong> 场即将开始
        </span>
      ` : ''}
    </div>
  ` : '';

  elements.performanceList.innerHTML = summaryHtml + performances.map(item => {
    const timeInfo = getTimeStatusInfo(item);
    const cardClass = getCardTimeClass(item);
    const needsManualUpdate = timeInfo && timeInfo.status === TIME_STATUS.EXPIRED && 
      !['finished', 'settled', 'cancelled'].includes(item.status);

    return `
    <article class="performance-card ${cardClass}">
      ${timeInfo ? `
      <div class="time-alert time-alert-${timeInfo.tone}">
        <span class="time-alert-icon">
          ${timeInfo.status === TIME_STATUS.EXPIRED ? '⏰' : timeInfo.status === TIME_STATUS.UPCOMING ? '🔔' : '🎭'}
        </span>
        <div class="time-alert-content">
          <strong>${escapeHtml(timeInfo.label)}</strong>
          <span>${escapeHtml(timeInfo.description)}</span>
        </div>
        ${needsManualUpdate ? `<button class="time-alert-btn" data-action="finish" data-id="${item.id}">标记结束</button>` : ''}
      </div>
      ` : ''}
      <div class="card-head">
        <div class="card-title-wrap">
          <h3 class="performance-title" data-action="detail" data-id="${item.id}" title="点击查看详情">${escapeHtml(item.title)}</h3>
          <p class="meta">
            ${escapeHtml(item.venue?.name || '')} · ${formatDateTime(item.startAt)} - ${formatDateTime(item.endAt)}<br />
            ${escapeHtml(item.organizer)} · ${escapeHtml(item.contactName)} ${escapeHtml(item.contactPhone)}
          </p>
        </div>
        <div class="card-badge-col">
          <span class="badge ${getBadgeClass(item.status)}">${escapeHtml(item.statusLabel)}</span>
          <button class="detail-btn" data-action="detail" data-id="${item.id}" title="查看详情">详情</button>
        </div>
      </div>
      <div class="ticket-meter">
        <span>票量<strong>${item.ticketTotal}</strong></span>
        <span>已售<strong>${item.soldTotal}</strong></span>
        <span>已核销<strong>${item.checkedInTotal}</strong></span>
        <span>票房<strong>${money.format(item.revenue)}</strong></span>
      </div>
      <div class="ticket-list">
        ${item.ticketTypes.map(ticket => `
          <span class="ticket-pill">${escapeHtml(ticket.name)} ${money.format(ticket.price)} · ${ticket.sold}/${ticket.total}</span>
        `).join('')}
      </div>
      <div class="card-actions">
        <button class="primary-btn" data-action="sell" data-id="${item.id}">售票</button>
        <button class="secondary-btn" data-action="finish" data-id="${item.id}">结束</button>
        <button class="secondary-btn" data-action="settle" data-id="${item.id}">结算</button>
        <button class="danger-btn" data-action="cancel" data-id="${item.id}">取消</button>
      </div>
    </article>
  `}).join('');
}

function renderOrders() {
  if (!state.dashboard.orders.length) {
    elements.orderList.innerHTML = '<div class="empty">暂无订单</div>';
    return;
  }

  elements.orderList.innerHTML = state.dashboard.orders.slice(0, 6).map(order => {
    const remaining = order.quantity - order.checkedIn;
    return `
      <article class="order-card">
        <div class="order-head">
          <div>
            <strong>${escapeHtml(order.buyerName)} · ${escapeHtml(order.checkCode)}</strong>
            <p class="order-meta">
              ${escapeHtml(order.performanceTitle)} · ${escapeHtml(order.ticketTypeName)} · ${order.quantity}张 · ${money.format(order.amount)}<br />
              已核销 ${order.checkedIn}/${order.quantity} · ${escapeHtml(order.channel)}
            </p>
          </div>
          <button class="secondary-btn" data-action="checkin" data-id="${order.id}" ${remaining <= 0 ? 'disabled' : ''}>核销</button>
        </div>
      </article>
    `;
  }).join('');
}

function render() {
  if (!state.dashboard) return;
  renderStats();
  renderVenueOptions();
  renderStatusOptions();
  renderPerformances();
  renderOrders();
}

function getTicketTypes(formData) {
  const names = formData.getAll('ticketName');
  const prices = formData.getAll('ticketPrice');
  const totals = formData.getAll('ticketTotal');
  return names.map((name, index) => ({
    name,
    price: Number(prices[index] || 0),
    total: Number(totals[index] || 0)
  })).filter(item => item.name && item.total > 0);
}

async function handlePerformanceSubmit(event) {
  event.preventDefault();
  elements.formMessage.textContent = '';
  const formData = new FormData(elements.performanceForm);
  const payload = Object.fromEntries(formData.entries());
  payload.ticketTypes = getTicketTypes(formData);

  try {
    await request('/api/performances', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    elements.performanceForm.reset();
    elements.performanceForm.ticketName[0].value = '普通票';
    elements.performanceForm.ticketPrice[0].value = '128';
    elements.performanceForm.ticketTotal[0].value = '80';
    elements.performanceForm.ticketName[1].value = '学生票';
    elements.performanceForm.ticketPrice[1].value = '88';
    elements.performanceForm.ticketTotal[1].value = '20';
    elements.formMessage.textContent = '已保存排期';
    await loadDashboard();
  } catch (error) {
    elements.formMessage.textContent = error.message;
  }
}

function findPerformance(id) {
  return state.dashboard.performances.find(item => item.id === id);
}

function findOrder(id) {
  return state.dashboard.orders.find(item => item.id === id);
}

function openSellDialog(performance) {
  state.pendingAction = async () => {
    const formData = new FormData(elements.actionForm);
    await request('/api/orders', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(formData.entries()))
    });
  };
  elements.dialogTitle.textContent = '登记售票';
  elements.dialogBody.innerHTML = `
    <div class="dialog-fields">
      <input type="hidden" name="performanceId" value="${performance.id}" />
      <label>
        票种
        <select name="ticketTypeId">
          ${performance.ticketTypes.map(ticket => {
            const remain = ticket.total - ticket.sold;
            return `<option value="${ticket.id}" ${remain <= 0 ? 'disabled' : ''}>${escapeHtml(ticket.name)} · ${money.format(ticket.price)} · 余 ${remain}</option>`;
          }).join('')}
        </select>
      </label>
      <label>
        购票人
        <input name="buyerName" required placeholder="姓名" />
      </label>
      <label>
        联系电话
        <input name="buyerPhone" required placeholder="手机号" />
      </label>
      <label>
        数量
        <input name="quantity" type="number" min="1" step="1" value="1" required />
      </label>
      <label>
        渠道
        <select name="channel">
          <option>现场</option>
          <option>小程序</option>
          <option>合作方</option>
          <option>电话预留</option>
        </select>
      </label>
    </div>
  `;
  elements.actionDialog.showModal();
}

function openCheckinDialog(order) {
  const remaining = order.quantity - order.checkedIn;
  state.pendingAction = async () => {
    const formData = new FormData(elements.actionForm);
    await request(`/api/orders/${order.id}/checkin`, {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(formData.entries()))
    });
  };
  elements.dialogTitle.textContent = '入场核销';
  elements.dialogBody.innerHTML = `
    <div class="dialog-fields">
      <label>
        核销数量
        <input name="quantity" type="number" min="1" max="${remaining}" step="1" value="${remaining}" required />
      </label>
      <label>
        操作人
        <input name="operator" value="前台" required />
      </label>
    </div>
  `;
  elements.actionDialog.showModal();
}

function openSettleDialog(performance) {
  state.pendingAction = async () => {
    const formData = new FormData(elements.actionForm);
    await request(`/api/performances/${performance.id}/settle`, {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(formData.entries()))
    });
  };
  const venueFee = performance.venue?.baseRent || 0;
  elements.dialogTitle.textContent = '结算场次';
  elements.dialogBody.innerHTML = `
    <div class="dialog-fields">
      <label>
        场租
        <input name="venueFee" type="number" min="0" step="1" value="${venueFee}" required />
      </label>
      <label>
        结算备注
        <textarea name="note" rows="3" placeholder="扣费、补贴或线下约定"></textarea>
      </label>
    </div>
  `;
  elements.actionDialog.showModal();
}

async function setPerformanceStatus(performanceId, status) {
  try {
    await request(`/api/performances/${performanceId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    await loadDashboard();
  } catch (error) {
    alert(`操作失败：${error.message}`);
  }
}

function openDetailDialog(performance) {
  const timeInfo = getTimeStatusInfo(performance);
  const needsManualUpdate = timeInfo && timeInfo.status === TIME_STATUS.EXPIRED && 
    !['finished', 'settled', 'cancelled'].includes(performance.status);

  const now = new Date();
  const startAt = new Date(performance.startAt);
  const endAt = new Date(performance.endAt);
  const timeStatus = getTimeStatus(performance);

  const getStatusSuggestion = () => {
    if (['finished', 'settled', 'cancelled'].includes(performance.status)) {
      return null;
    }
    if (timeStatus === TIME_STATUS.EXPIRED) {
      return {
        icon: '⚠️',
        title: '演出已结束，请及时更新状态',
        desc: '当前场次时间已过，为保证运营数据准确，请确认场次实际状态后手动更新。',
        actions: [
          { label: '标记已结束', action: 'finish', class: 'primary-btn' },
          { label: '取消场次', action: 'cancel', class: 'danger-btn' }
        ]
      };
    }
    if (timeStatus === TIME_STATUS.ONGOING) {
      return {
        icon: '🎭',
        title: '演出正在进行中',
        desc: '请做好现场核销工作，演出结束后记得标记状态。',
        actions: null
      };
    }
    if (timeStatus === TIME_STATUS.UPCOMING) {
      const remainingMs = startAt - now;
      const remainingMins = Math.ceil(remainingMs / (1000 * 60));
      return {
        icon: '🔔',
        title: `距离开演还有约 ${remainingMins} 分钟`,
        desc: '请准备检票设备，安排好现场工作人员就位。',
        actions: null
      };
    }
    return null;
  };

  const suggestion = getStatusSuggestion();

  const performanceOrders = state.dashboard.orders.filter(o => o.performanceId === performance.id);
  const paidOrders = performanceOrders.filter(o => o.status === 'paid');
  const totalAmount = paidOrders.reduce((sum, o) => sum + o.amount, 0);

  elements.detailTitle.textContent = performance.title;
  elements.detailBody.innerHTML = `
    ${timeInfo ? `
    <div class="time-alert time-alert-${timeInfo.tone} detail-time-alert">
      <span class="time-alert-icon">
        ${timeInfo.status === TIME_STATUS.EXPIRED ? '⏰' : timeInfo.status === TIME_STATUS.UPCOMING ? '🔔' : '🎭'}
      </span>
      <div class="time-alert-content">
        <strong>${escapeHtml(timeInfo.label)}</strong>
        <span>${escapeHtml(timeInfo.description)}</span>
      </div>
      ${needsManualUpdate ? `<button class="time-alert-btn" data-detail-action="finish" data-id="${performance.id}">标记结束</button>` : ''}
    </div>
    ` : ''}

    ${suggestion ? `
    <div class="detail-suggestion">
      <div class="suggestion-icon">${suggestion.icon}</div>
      <div class="suggestion-body">
        <h4>${suggestion.title}</h4>
        <p>${suggestion.desc}</p>
        ${suggestion.actions ? `
        <div class="suggestion-actions">
          ${suggestion.actions.map(a => `
            <button class="${a.class}" data-detail-action="${a.action}" data-id="${performance.id}">${a.label}</button>
          `).join('')}
        </div>
        ` : ''}
      </div>
    </div>
    ` : ''}

    <div class="detail-section">
      <h4>场次信息</h4>
      <div class="detail-grid">
        <div class="detail-item">
          <span class="detail-label">当前状态</span>
          <span class="badge ${getBadgeClass(performance.status)}">${escapeHtml(performance.statusLabel)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">演出类型</span>
          <span class="detail-value">${escapeHtml(performance.category || '-')}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">演出场地</span>
          <span class="detail-value">${escapeHtml(performance.venue?.name || '-')}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">开始时间</span>
          <span class="detail-value">${formatDateTime(performance.startAt)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">结束时间</span>
          <span class="detail-value">${formatDateTime(performance.endAt)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">主办方</span>
          <span class="detail-value">${escapeHtml(performance.organizer || '-')}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">联系人</span>
          <span class="detail-value">${escapeHtml(performance.contactName || '-')}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">联系电话</span>
          <span class="detail-value">${escapeHtml(performance.contactPhone || '-')}</span>
        </div>
      </div>
    </div>

    <div class="detail-section">
      <h4>售票统计</h4>
      <div class="ticket-meter">
        <span>总票量<strong>${performance.ticketTotal}</strong></span>
        <span>已售出<strong>${performance.soldTotal}</strong></span>
        <span>已核销<strong>${performance.checkedInTotal}</strong></span>
        <span>票房收入<strong>${money.format(performance.revenue)}</strong></span>
      </div>
    </div>

    <div class="detail-section">
      <h4>票种明细</h4>
      <div class="detail-ticket-list">
        ${performance.ticketTypes.map(t => {
          const remain = t.total - t.sold;
          const percent = t.total > 0 ? Math.round((t.sold / t.total) * 100) : 0;
          return `
            <div class="detail-ticket-row">
              <div class="detail-ticket-head">
                <span class="detail-ticket-name">${escapeHtml(t.name)}</span>
                <span class="detail-ticket-price">${money.format(t.price)}</span>
              </div>
              <div class="detail-ticket-progress">
                <div class="detail-ticket-bar" style="width:${percent}%"></div>
              </div>
              <div class="detail-ticket-meta">
                <span>已售 ${t.sold}/${t.total}</span>
                <span>已核销 ${t.checkedIn}</span>
                <span>剩余 ${remain}</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    ${performance.notes ? `
    <div class="detail-section">
      <h4>备注信息</h4>
      <p class="detail-notes">${escapeHtml(performance.notes)}</p>
    </div>
    ` : ''}

    ${performanceOrders.length > 0 ? `
    <div class="detail-section">
      <h4>最近订单 (${performanceOrders.length} 笔，合计 ${money.format(totalAmount)})</h4>
      <div class="detail-order-list">
        ${performanceOrders.slice(0, 10).map(o => {
          const remaining = o.quantity - o.checkedIn;
          return `
            <div class="detail-order-row">
              <div>
                <strong>${escapeHtml(o.buyerName)}</strong>
                <span class="detail-order-code">${escapeHtml(o.checkCode)}</span>
              </div>
              <div class="detail-order-info">
                <span>${escapeHtml(o.ticketTypeName)} ×${o.quantity}</span>
                <span>${money.format(o.amount)}</span>
                <span>核销 ${o.checkedIn}/${o.quantity}</span>
              </div>
              <button class="secondary-btn" data-action="checkin" data-id="${o.id}" ${remaining <= 0 ? 'disabled' : ''}>核销</button>
            </div>
          `;
        }).join('')}
      </div>
    </div>
    ` : ''}

    <div class="detail-actions-bar">
      <div class="detail-actions-title">状态变更操作</div>
      <div class="detail-actions">
        <button class="primary-btn" data-detail-action="sell" data-id="${performance.id}" ${['finished', 'settled', 'cancelled'].includes(performance.status) ? 'disabled' : ''}>售票</button>
        <button class="secondary-btn" data-detail-action="finish" data-id="${performance.id}" ${['finished', 'settled', 'cancelled'].includes(performance.status) ? 'disabled' : ''}>标记结束</button>
        <button class="secondary-btn" data-detail-action="settle" data-id="${performance.id}" ${['settled', 'cancelled'].includes(performance.status) ? 'disabled' : ''}>结算</button>
        <button class="danger-btn" data-detail-action="cancel" data-id="${performance.id}" ${['finished', 'settled', 'cancelled'].includes(performance.status) ? 'disabled' : ''}>取消场次</button>
      </div>
    </div>
  `;

  elements.detailDialog.showModal();
}

async function handleDetailDialogClick(event) {
  const target = event.target;
  const actionBtn = target.closest('[data-detail-action]');
  const checkinBtn = target.closest('button[data-action="checkin"]');

  if (checkinBtn) {
    event.preventDefault();
    event.stopPropagation();
    const id = checkinBtn.dataset.id;
    openCheckinDialog(findOrder(id));
    elements.detailDialog.close();
    return;
  }

  if (actionBtn) {
    event.preventDefault();
    event.stopPropagation();
    const action = actionBtn.dataset.detailAction;
    const id = actionBtn.dataset.id;
    const perf = findPerformance(id);

    elements.detailDialog.close();

    if (action === 'sell') {
      openSellDialog(perf);
    } else if (action === 'settle') {
      openSettleDialog(perf);
    } else if (action === 'finish') {
      const confirmed = confirm(`确定要将「${perf?.title || '该场次'}」标记为已结束吗？`);
      if (confirmed) {
        await setPerformanceStatus(id, 'finished');
      }
    } else if (action === 'cancel') {
      const confirmed = confirm(`确定要取消「${perf?.title || '该场次'}」吗？`);
      if (confirmed) {
        await setPerformanceStatus(id, 'cancelled');
      }
    }
  }
}

async function handleListClick(event) {
  const detailTrigger = event.target.closest('[data-action="detail"]');
  if (detailTrigger && !detailTrigger.disabled) {
    const id = detailTrigger.dataset.id;
    openDetailDialog(findPerformance(id));
    return;
  }

  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  const id = button.dataset.id;

  if (action === 'sell') {
    openSellDialog(findPerformance(id));
  }
  if (action === 'checkin') {
    openCheckinDialog(findOrder(id));
  }
  if (action === 'settle') {
    openSettleDialog(findPerformance(id));
  }
  if (action === 'finish') {
    const perf = findPerformance(id);
    const confirmed = confirm(`确定要将「${perf?.title || '该场次'}」标记为已结束吗？`);
    if (confirmed) {
      button.disabled = true;
      const originalText = button.textContent;
      button.textContent = '处理中...';
      await setPerformanceStatus(id, 'finished');
      button.disabled = false;
      button.textContent = originalText;
    }
  }
  if (action === 'cancel') {
    const perf = findPerformance(id);
    const confirmed = confirm(`确定要取消「${perf?.title || '该场次'}」吗？`);
    if (confirmed) {
      await setPerformanceStatus(id, 'cancelled');
    }
  }
}

async function handleDialogSubmit(event) {
  event.preventDefault();
  if (!state.pendingAction) return;
  try {
    await state.pendingAction();
    state.pendingAction = null;
    elements.actionDialog.close();
    await loadDashboard();
  } catch (error) {
    elements.dialogTitle.textContent = error.message;
  }
}

elements.refreshBtn.addEventListener('click', loadDashboard);
elements.performanceForm.addEventListener('submit', handlePerformanceSubmit);
elements.statusFilter.addEventListener('change', event => {
  state.statusFilter = event.target.value;
  renderPerformances();
});
elements.performanceList.addEventListener('click', handleListClick);
elements.orderList.addEventListener('click', handleListClick);
elements.actionForm.addEventListener('submit', handleDialogSubmit);
elements.detailCloseBtn.addEventListener('click', () => elements.detailDialog.close());
elements.detailBody.addEventListener('click', handleDetailDialogClick);
elements.detailDialog.addEventListener('click', event => {
  if (event.target === elements.detailDialog) {
    elements.detailDialog.close();
  }
});

loadDashboard().catch(error => {
  elements.performanceList.innerHTML = `<div class="empty">${escapeHtml(error.message)}</div>`;
});

let timeRefreshTimer = null;

function startTimeRefresh() {
  if (timeRefreshTimer) return;
  timeRefreshTimer = setInterval(() => {
    if (state.dashboard) {
      renderPerformances();
    }
  }, 60 * 1000);
}

function stopTimeRefresh() {
  if (timeRefreshTimer) {
    clearInterval(timeRefreshTimer);
    timeRefreshTimer = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopTimeRefresh();
  } else {
    if (state.dashboard) {
      renderPerformances();
    }
    startTimeRefresh();
  }
});

startTimeRefresh();
