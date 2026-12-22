const $ = (id) => document.getElementById(id);
const state = { compiler: 'mali', caps: null, busy: false, result: null, dirty: false };
const examples = {
  'OpenGL ES': {
    vertexCode:
      '#version 300 es\nprecision highp float;\n\nlayout(location = 0) in vec3 position;\n\nvoid main() {\n  gl_Position = vec4(position, 1.0);\n}\n',
    fragmentCode:
      '#version 300 es\nprecision mediump float;\n\nlayout(location = 0) out vec4 color;\n\nvoid main() {\n  color = vec4(0.2, 0.6, 0.5, 1.0);\n}\n',
  },
  Vulkan: {
    vertexCode:
      '#version 450\n\nlayout(location = 0) in vec3 position;\n\nvoid main() {\n  gl_Position = vec4(position, 1.0);\n}\n',
    fragmentCode:
      '#version 450\n\nlayout(location = 0) out vec4 color;\n\nvoid main() {\n  color = vec4(0.2, 0.6, 0.5, 1.0);\n}\n',
  },
};
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}
function options(id, values, preferred) {
  const select = $(id);
  select.replaceChildren(...values.map((value) => {
    const node = element('option', value === 'OpenGLES' ? 'OpenGL ES' : value);
    node.value = value;
    return node;
  }));
  if (values.includes(preferred)) select.value = preferred;
}
function updateApis() {
  const caps = state.caps?.compilers[state.compiler];
  const apis = state.compiler === 'mali' && caps?.cores
    ? caps?.cores.find((c) => c.core === $('target').value)?.apis ?? []
    : caps?.apis ?? [];
  options('api', apis, $('api').value);
}
function buildCompilerChoices() {
  const groups = [['mobile', '移动端 GPU'], ['desktop', '桌面 GPU']];
  $('compilerChoices').replaceChildren();
  for (const [segment, label] of groups) {
    const compilers = Object.entries(state.caps?.compilers ?? {}).filter(([, c]) =>
      (c.segment ?? 'mobile') === segment
    );
    if (!compilers.length) continue;
    const group = element('div', undefined, 'compiler-group');
    const choices = element('div', undefined, 'compiler-switch');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', label);
    group.append(element('h3', label));
    for (const [id, caps] of compilers) {
      const button = element('button');
      button.type = 'button';
      button.dataset.compiler = id;
      button.append(element('strong', caps.label ?? id), element('span', caps.vendor ?? id));
      button.append(element('small', caps.available ? '可用' : '未就绪'));
      choices.append(button);
    }
    group.append(choices);
    $('compilerChoices').append(group);
  }
}
function updateCompiler() {
  const caps = state.caps?.compilers[state.compiler];
  document.querySelectorAll('[data-compiler]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.compiler === state.compiler));
    button.disabled = state.busy;
  });
  $('targetLabel').textContent = state.compiler === 'mali' ? 'GPU 核心' : 'GPU 目标';
  options(
    'target',
    state.compiler === 'mali' ? caps?.cores.map((c) => c.core) ?? [] : caps?.architectures ?? [],
    caps?.defaultTarget ?? (state.compiler === 'mali' ? 'Immortalis-G925' : 'a730'),
  );
  updateApis();
  $('compilerVersion').textContent = caps?.version ? `Compiler v${caps.version}` : '';
  $('inputFormat').textContent = `输入格式：${caps?.language ?? 'GLSL'} 源代码 · Vertex + Fragment`;
  $('capabilityMessage').replaceChildren(
    document.createTextNode(
      !caps
        ? '无法连接服务，请刷新页面重试。'
        : caps.available
        ? caps.note ?? '编译器已就绪。选择 GPU 和图形 API 后提交源码。'
        : caps.reason,
    ),
  );
  if (caps?.docs) {
    const link = element('a', ' 官方工具说明 ↗');
    link.href = caps.docs;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    $('capabilityMessage').append(link);
  }
  $('capabilityMessage').className = `notice${caps?.available ? '' : ' unavailable'}`;
  $('sourceHint').textContent = '两段代码均为必填；GLSL 默认入口点 main。';
  updateBusy();
}
function updateBusy() {
  const caps = state.caps?.compilers[state.compiler];
  $('compileButton').disabled = state.busy || !caps?.available;
  $('compileButton').textContent = state.busy ? '正在编译…' : '编译并分析 →';
  for (
    const id of [
      'target',
      'api',
      'loadExample',
      'vertexFile',
      'fragmentFile',
      'vertexCode',
      'fragmentCode',
    ]
  ) $(id).disabled = state.busy;
  document.querySelectorAll('[data-compiler]').forEach((b) => b.disabled = state.busy);
}
function loadExample() {
  const sample = examples[$('api').value] ?? examples['OpenGL ES'];
  for (const id of ['vertexCode', 'fragmentCode']) $(id).value = sample[id];
  state.dirty = false;
}
function table(rows, headings = ['指标', '数值']) {
  const node = element('table');
  const head = element('tr');
  for (const value of headings) head.append(element('th', value));
  const thead = element('thead');
  thead.append(head);
  node.append(thead);
  const body = element('tbody');
  for (const row of rows) {
    const tr = element('tr');
    for (const value of row) tr.append(element('td', value ?? '—'));
    body.append(tr);
  }
  node.append(body);
  return node;
}
function details(title, content) {
  const node = element('details');
  node.append(element('summary', title), element('pre', content));
  return node;
}
function renderMali(result) {
  const grid = element('div', undefined, 'result-grid');
  for (const [stage, name] of [['VS', '顶点着色器'], ['FS', '片段着色器']]) {
    const card = element('article', undefined, 'report');
    const info = result[stage]?.shaders?.[0];
    card.append(element('h3', name));
    if (!info) {
      card.append(element('p', '报告中没有该阶段的数据'));
      grid.append(card);
      continue;
    }
    card.append(
      element(
        'p',
        `${info.hardware?.core ?? '—'} · ${info.shader?.api ?? '—'} · ${
          info.hardware?.architecture ?? '—'
        }`,
        'muted',
      ),
    );
    for (const variant of info.variants ?? []) {
      card.append(element('h4', variant.name || '默认变体'));
      const pipelines = info.hardware?.pipelines ?? [];
      const performance = variant.performance;
      if (performance) {
        const counts = performance.total_cycles?.cycle_count ?? [];
        card.append(
          table(
            counts.map((
              _,
              i,
            ) => [
              pipelines[i]?.display_name ?? pipelines[i]?.name ?? `管线 ${i + 1}`,
              counts[i],
              performance.shortest_path_cycles?.cycle_count?.[i],
              performance.longest_path_cycles?.cycle_count?.[i],
            ]),
            ['管线', '总周期', '最短路径', '最长路径'],
          ),
        );
      }
      if (variant.properties?.length) {
        card.append(
          table(
            variant.properties.map((
              p,
            ) => [
              p.display_name || p.name,
              typeof p.value === 'object' ? JSON.stringify(p.value) : p.value,
            ]),
          ),
        );
      }
    }
    if (info.properties?.length) {
      card.append(
        element('h4', '着色器属性'),
        table(
          info.properties.map((
            p,
          ) => [
            p.display_name || p.name,
            typeof p.value === 'object' ? JSON.stringify(p.value) : p.value,
          ]),
        ),
      );
    }
    for (const [key, label] of [['warnings', '警告'], ['notes', '说明']]) {
      if (info[key]?.length) {
        const list = element('ul');
        for (const note of info[key]) list.append(element('li', note));
        card.append(element('h4', label), list);
      }
    }
    grid.append(card);
  }
  $('result').append(grid);
}
function renderAdreno(result) {
  const grid = element('div', undefined, 'result-grid');
  for (const [stage, stats] of Object.entries(result.statistics ?? {})) {
    const card = element('article', undefined, 'report');
    card.append(
      element(
        'h3',
        { VS: '顶点着色器', FS: '片段着色器', BindingVS: 'Binning 顶点阶段' }[stage] ?? stage,
      ),
    );
    card.append(
      table(Object.entries(stats).map(([key, value]) => [key.replace(/([A-Z])/g, ' $1'), value])),
    );
    grid.append(card);
  }
  $('result').append(grid);
  if (result.output) $('result').append(details('查看 AOC 原始输出', result.output));
}
function renderVendor(result) {
  const grid = element('div', undefined, 'result-grid');
  for (const [stage, label] of [['VS', '顶点着色器'], ['FS', '片段着色器']]) {
    const report = result[stage];
    const card = element('article', undefined, 'report');
    card.append(element('h3', label));
    if (report?.metrics && Object.keys(report.metrics).length) {
      card.append(table(Object.entries(report.metrics)));
    }
    for (const output of report?.outputs ?? []) {
      const block = details(
        output.name,
        output.data === undefined ? output.text ?? '' : JSON.stringify(output.data, null, 2),
      );
      if (!Object.keys(report.metrics ?? {}).length && output.kind === 'isa') block.open = true;
      card.append(block);
    }
    grid.append(card);
  }
  for (const note of result.notes ?? []) $('result').append(element('p', note, 'notice'));
  $('result').append(grid);
}
$('compilerChoices').addEventListener('click', (event) => {
  const button = event.target.closest('[data-compiler]');
  if (!button || state.busy) return;
  state.compiler = button.dataset.compiler;
  updateCompiler();
});
for (const id of ['vertexCode', 'fragmentCode']) {
  $(id).addEventListener('input', () => {
    state.dirty = true;
  });
}
$('target').addEventListener('change', updateApis);
$('loadExample').addEventListener('click', loadExample);
for (const stage of ['vertex', 'fragment']) {
  $(`${stage}File`).addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > (state.caps?.limits.maxBodyBytes ?? 1048576)) {
        throw new Error('文件超过请求体大小限制');
      }
      $(`${stage}Code`).value = await file.text();
    } catch (error) {
      $('resultStatus').textContent = error.message;
      $('resultStatus').className = 'error-text';
    }
    event.target.value = '';
  });
}
$('compileForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (
    state.busy || !state.caps?.compilers[state.compiler].available
  ) return;
  const body = {
    vertexCode: $('vertexCode').value,
    fragmentCode: $('fragmentCode').value,
    api: $('api').value,
  };
  body[state.compiler === 'mali' ? 'core' : state.compiler === 'adreno' ? 'arch' : 'target'] =
    $('target').value;
  state.busy = true;
  state.result = null;
  updateBusy();
  $('downloadResult').disabled = true;
  $('result').replaceChildren();
  $('resultStatus').className = 'muted';
  $('resultStatus').textContent = '正在编译并生成性能报告…';
  const start = performance.now();
  try {
    if (!body.vertexCode.trim() || !body.fragmentCode.trim()) {
      throw new Error('顶点和片段着色器均不能为空');
    }
    if (new TextEncoder().encode(JSON.stringify(body)).length > state.caps.limits.maxBodyBytes) {
      throw new Error('JSON 请求体超过服务大小限制');
    }
    const response = await fetch(`/api/v1/compile/${state.compiler}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(state.caps.limits.timeoutMs + 10000),
    });
    const data = await response.json();
    state.result = data;
    $('downloadResult').disabled = false;
    if (!response.ok || !data.success) {
      $('resultStatus').className = 'error-text';
      $('resultStatus').textContent = `${data.errorCode ?? response.status} · ${
        data.message ?? '编译失败'
      }`;
      $('result').append(
        element(
          'pre',
          `${data.error ?? '无错误详情'}\n\n请求 ID: ${
            data.requestId ?? response.headers.get('X-Request-Id') ?? '—'
          }`,
          'error-text',
        ),
      );
      return;
    }
    $('resultStatus').textContent = `编译成功 · ${
      ((performance.now() - start) / 1000).toFixed(2)
    } 秒 · ${
      body.core ?? body.arch ?? body.target ?? state.caps.compilers[state.compiler].label
    } · ${body.api}`;
    if (state.compiler === 'mali') renderMali(data.result);
    else if (state.compiler === 'adreno') renderAdreno(data.result);
    else renderVendor(data.result);
    $('result').append(details('查看完整 JSON 报告', JSON.stringify(data, null, 2)));
  } catch (error) {
    $('resultStatus').className = 'error-text';
    $('resultStatus').textContent = error.name === 'TimeoutError'
      ? '请求超时，请稍后重试。'
      : `请求失败：${error.message}`;
  } finally {
    state.busy = false;
    updateBusy();
  }
});
$('downloadResult').addEventListener('click', () => {
  if (!state.result) return;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(state.result, null, 2)], { type: 'application/json' }),
  );
  const link = element('a');
  link.href = url;
  link.download = 'offline-compiler-report.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
loadExample();
(async () => {
  try {
    const response = await fetch('/api/v1/capabilities', { signal: AbortSignal.timeout(70000) });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message);
    state.caps = data.result;
    const available = Object.values(state.caps.compilers).filter((c) => c.available).length;
    $('serviceStatus').textContent =
      `${state.caps.platform.os} / ${state.caps.platform.arch} · ${available} 个分析工具可用`;
    $('serviceStatus').className = `badge${available ? ' ready' : ''}`;
    const preferred = Object.entries(state.caps.compilers).find(([, c]) =>
      c.available && !c.legacy && c.analysisKind === 'performance'
    ) ?? Object.entries(state.caps.compilers).find(([, c]) =>
      c.available
    );
    if (preferred) state.compiler = preferred[0];
    buildCompilerChoices();
  } catch {
    $('serviceStatus').textContent = '服务连接失败';
  }
  updateCompiler();
  if (!state.dirty) loadExample();
})();
