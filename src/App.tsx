import {
  ArchiveRestore,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardCheck,
  Download,
  Edit3,
  Flag,
  LayoutDashboard,
  ListPlus,
  Plus,
  RefreshCcw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { ChangeEvent, FormEvent, RefObject, useEffect, useMemo, useRef, useState } from "react";

type TaskLevel = "day" | "week" | "month";
type Priority = "low" | "medium" | "high";
type ViewKey = "today" | "week" | "month" | "review" | "data";

type Task = {
  id: string;
  title: string;
  description: string;
  level: TaskLevel;
  period: string;
  completed: boolean;
  priority: Priority;
  category: string;
  startTime?: string;
  endTime?: string;
  parentId?: string;
  createdAt: string;
  updatedAt: string;
};

type ReviewStats = {
  total: number;
  completed: number;
  pending: number;
  overdue: number;
  completionRate: number;
};

type Review = {
  id: string;
  level: TaskLevel;
  period: string;
  summary: string;
  stats: ReviewStats;
  updatedAt: string;
};

type AppState = {
  tasks: Task[];
  reviews: Review[];
  preferences: {
    activeView: ViewKey;
  };
};

type TaskDraft = {
  title: string;
  description: string;
  category: string;
  priority: Priority;
  startTime: string;
  endTime: string;
  parentId: string;
};

const STORAGE_KEY = "daily-planner-todolist-v1";
const today = new Date();
const todayKey = toDateKey(today);
const weekKey = toWeekKey(today);
const monthKey = toMonthKey(today);

const emptyDraft: TaskDraft = {
  title: "",
  description: "",
  category: "工作",
  priority: "medium",
  startTime: "",
  endTime: "",
  parentId: "",
};

const viewItems: Array<{ key: ViewKey; label: string; icon: typeof LayoutDashboard }> = [
  { key: "today", label: "今日", icon: CalendarDays },
  { key: "week", label: "本周", icon: ClipboardCheck },
  { key: "month", label: "本月", icon: Flag },
  { key: "review", label: "复盘", icon: Edit3 },
  { key: "data", label: "数据", icon: ArchiveRestore },
];

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toMonthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function toWeekKey(date: Date) {
  const working = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNumber = working.getUTCDay() || 7;
  working.setUTCDate(working.getUTCDate() + 4 - dayNumber);
  const yearStart = new Date(Date.UTC(working.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((working.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${working.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createInitialState(): AppState {
  const now = new Date().toISOString();
  const monthTaskId = createId("task");
  const weekTaskId = createId("task");
  return {
    tasks: [
      {
        id: monthTaskId,
        title: "建立稳定的日程节奏",
        description: "把本月最重要的方向写清楚，再逐周拆解。",
        level: "month",
        period: monthKey,
        completed: false,
        priority: "high",
        category: "成长",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: weekTaskId,
        title: "规划本周优先事项",
        description: "从月目标中选择 2-3 个重点推进。",
        level: "week",
        period: weekKey,
        completed: false,
        priority: "high",
        category: "工作",
        parentId: monthTaskId,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: createId("task"),
        title: "写下今天最重要的三件事",
        description: "完成后在复盘里记录阻碍和收获。",
        level: "day",
        period: todayKey,
        completed: false,
        priority: "medium",
        category: "工作",
        startTime: "09:00",
        endTime: "09:30",
        parentId: weekTaskId,
        createdAt: now,
        updatedAt: now,
      },
    ],
    reviews: [],
    preferences: {
      activeView: "today",
    },
  };
}

function loadState(): AppState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return createInitialState();
    const parsed = JSON.parse(saved) as AppState;
    if (!isAppState(parsed)) return createInitialState();
    return parsed;
  } catch {
    return createInitialState();
  }
}

function isAppState(value: unknown): value is AppState {
  const state = value as AppState;
  return Boolean(
    state &&
      Array.isArray(state.tasks) &&
      Array.isArray(state.reviews) &&
      state.preferences &&
      typeof state.preferences.activeView === "string",
  );
}

function priorityLabel(priority: Priority) {
  return {
    high: "高",
    medium: "中",
    low: "低",
  }[priority];
}

function levelLabel(level: TaskLevel) {
  return {
    day: "每日",
    week: "每周",
    month: "每月",
  }[level];
}

function periodForLevel(level: TaskLevel) {
  if (level === "day") return todayKey;
  if (level === "week") return weekKey;
  return monthKey;
}

function calculateStats(tasks: Task[], level: TaskLevel, period: string): ReviewStats {
  const scoped = tasks.filter((task) => task.level === level && task.period === period);
  const completed = scoped.filter((task) => task.completed).length;
  const pending = scoped.length - completed;
  const overdue = scoped.filter((task) => !task.completed && task.level === "day" && task.period < todayKey).length;
  return {
    total: scoped.length,
    completed,
    pending,
    overdue,
    completionRate: scoped.length ? Math.round((completed / scoped.length) * 100) : 0,
  };
}

export function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [activeView, setActiveView] = useState<ViewKey>(state.preferences.activeView);
  const [drafts, setDrafts] = useState<Record<TaskLevel, TaskDraft>>({
    day: { ...emptyDraft },
    week: { ...emptyDraft },
    month: { ...emptyDraft },
  });
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [reviewLevel, setReviewLevel] = useState<TaskLevel>("day");
  const [importStatus, setImportStatus] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, preferences: { activeView } }));
  }, [state, activeView]);

  const currentStats = useMemo(
    () => ({
      day: calculateStats(state.tasks, "day", todayKey),
      week: calculateStats(state.tasks, "week", weekKey),
      month: calculateStats(state.tasks, "month", monthKey),
    }),
    [state.tasks],
  );

  const activePeriod = periodForLevel(reviewLevel);
  const activeReview = state.reviews.find((review) => review.level === reviewLevel && review.period === activePeriod);

  function updateDraft(level: TaskLevel, field: keyof TaskDraft, value: string) {
    setDrafts((current) => ({
      ...current,
      [level]: {
        ...current[level],
        [field]: value,
      },
    }));
  }

  function addTask(level: TaskLevel, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const draft = drafts[level];
    if (!draft.title.trim()) return;
    const now = new Date().toISOString();
    const task: Task = {
      id: createId("task"),
      title: draft.title.trim(),
      description: draft.description.trim(),
      level,
      period: periodForLevel(level),
      completed: false,
      priority: draft.priority,
      category: draft.category.trim() || "未分类",
      createdAt: now,
      updatedAt: now,
      ...(draft.startTime ? { startTime: draft.startTime } : {}),
      ...(draft.endTime ? { endTime: draft.endTime } : {}),
      ...(draft.parentId ? { parentId: draft.parentId } : {}),
    };
    setState((current) => ({ ...current, tasks: [task, ...current.tasks] }));
    setDrafts((current) => ({ ...current, [level]: { ...emptyDraft } }));
  }

  function toggleTask(id: string) {
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((task) =>
        task.id === id ? { ...task, completed: !task.completed, updatedAt: new Date().toISOString() } : task,
      ),
    }));
  }

  function deleteTask(id: string) {
    setState((current) => ({
      ...current,
      tasks: current.tasks
        .filter((task) => task.id !== id)
        .map((task) => (task.parentId === id ? { ...task, parentId: undefined } : task)),
    }));
  }

  function startEditing(task: Task) {
    setEditingTaskId(task.id);
    setEditingTitle(task.title);
  }

  function saveEditing() {
    if (!editingTaskId || !editingTitle.trim()) return;
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((task) =>
        task.id === editingTaskId
          ? { ...task, title: editingTitle.trim(), updatedAt: new Date().toISOString() }
          : task,
      ),
    }));
    setEditingTaskId(null);
    setEditingTitle("");
  }

  function saveReview(summary: string) {
    const stats = calculateStats(state.tasks, reviewLevel, activePeriod);
    const now = new Date().toISOString();
    setState((current) => {
      const existing = current.reviews.find(
        (review) => review.level === reviewLevel && review.period === activePeriod,
      );
      const nextReview: Review = {
        id: existing?.id ?? createId("review"),
        level: reviewLevel,
        period: activePeriod,
        summary,
        stats,
        updatedAt: now,
      };
      return {
        ...current,
        reviews: existing
          ? current.reviews.map((review) => (review.id === existing.id ? nextReview : review))
          : [nextReview, ...current.reviews],
      };
    });
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `日程清单备份-${todayKey}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function importData(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!isAppState(parsed)) {
          setImportStatus("导入失败：文件格式不正确。");
          return;
        }
        setState(parsed);
        setActiveView(parsed.preferences.activeView || "today");
        setImportStatus("导入成功，数据已恢复。");
      } catch {
        setImportStatus("导入失败：无法读取 JSON 文件。");
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  }

  function resetDemoData() {
    const next = createInitialState();
    setState(next);
    setActiveView("today");
    setImportStatus("已恢复为初始示例数据。");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Check size={20} />
          </div>
          <div>
            <h1>日程清单</h1>
            <p>{todayKey}</p>
          </div>
        </div>

        <nav className="nav-list" aria-label="主导航">
          {viewItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                className={activeView === item.key ? "nav-item active" : "nav-item"}
                key={item.key}
                onClick={() => setActiveView(item.key)}
                title={item.label}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-summary">
          <span>今日完成</span>
          <strong>{currentStats.day.completionRate}%</strong>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${currentStats.day.completionRate}%` }} />
          </div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">个人规划工作台</p>
            <h2>{viewItems.find((item) => item.key === activeView)?.label}</h2>
          </div>
          <div className="stat-strip">
            <Stat label="今日" value={`${currentStats.day.completed}/${currentStats.day.total}`} />
            <Stat label="本周" value={`${currentStats.week.completed}/${currentStats.week.total}`} />
            <Stat label="本月" value={`${currentStats.month.completed}/${currentStats.month.total}`} />
          </div>
        </header>

        {activeView === "today" && (
          <PlannerView
            level="day"
            title="今日任务"
            period={todayKey}
            parentOptions={state.tasks.filter((task) => task.level === "week" && task.period === weekKey)}
            tasks={state.tasks}
            draft={drafts.day}
            stats={currentStats.day}
            editingTaskId={editingTaskId}
            editingTitle={editingTitle}
            onDraftChange={updateDraft}
            onAddTask={addTask}
            onToggle={toggleTask}
            onDelete={deleteTask}
            onStartEditing={startEditing}
            onEditingTitleChange={setEditingTitle}
            onSaveEditing={saveEditing}
          />
        )}

        {activeView === "week" && (
          <PlannerView
            level="week"
            title="本周计划"
            period={weekKey}
            parentOptions={state.tasks.filter((task) => task.level === "month" && task.period === monthKey)}
            tasks={state.tasks}
            draft={drafts.week}
            stats={currentStats.week}
            editingTaskId={editingTaskId}
            editingTitle={editingTitle}
            onDraftChange={updateDraft}
            onAddTask={addTask}
            onToggle={toggleTask}
            onDelete={deleteTask}
            onStartEditing={startEditing}
            onEditingTitleChange={setEditingTitle}
            onSaveEditing={saveEditing}
          />
        )}

        {activeView === "month" && (
          <PlannerView
            level="month"
            title="本月目标"
            period={monthKey}
            parentOptions={[]}
            tasks={state.tasks}
            draft={drafts.month}
            stats={currentStats.month}
            editingTaskId={editingTaskId}
            editingTitle={editingTitle}
            onDraftChange={updateDraft}
            onAddTask={addTask}
            onToggle={toggleTask}
            onDelete={deleteTask}
            onStartEditing={startEditing}
            onEditingTitleChange={setEditingTitle}
            onSaveEditing={saveEditing}
          />
        )}

        {activeView === "review" && (
          <ReviewView
            reviewLevel={reviewLevel}
            setReviewLevel={setReviewLevel}
            activeReview={activeReview}
            activePeriod={activePeriod}
            reviews={state.reviews}
            stats={calculateStats(state.tasks, reviewLevel, activePeriod)}
            onSaveReview={saveReview}
          />
        )}

        {activeView === "data" && (
          <DataView
            tasks={state.tasks}
            reviews={state.reviews}
            importStatus={importStatus}
            importInputRef={importInputRef}
            onExport={exportData}
            onImportClick={() => importInputRef.current?.click()}
            onImport={importData}
            onReset={resetDemoData}
          />
        )}
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

type PlannerViewProps = {
  level: TaskLevel;
  title: string;
  period: string;
  parentOptions: Task[];
  tasks: Task[];
  draft: TaskDraft;
  stats: ReviewStats;
  editingTaskId: string | null;
  editingTitle: string;
  onDraftChange: (level: TaskLevel, field: keyof TaskDraft, value: string) => void;
  onAddTask: (level: TaskLevel, event: FormEvent<HTMLFormElement>) => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onStartEditing: (task: Task) => void;
  onEditingTitleChange: (value: string) => void;
  onSaveEditing: () => void;
};

function PlannerView(props: PlannerViewProps) {
  const {
    level,
    title,
    period,
    parentOptions,
    tasks,
    draft,
    stats,
    editingTaskId,
    editingTitle,
    onDraftChange,
    onAddTask,
    onToggle,
    onDelete,
    onStartEditing,
    onEditingTitleChange,
    onSaveEditing,
  } = props;
  const scopedTasks = tasks
    .filter((task) => task.level === level && task.period === period)
    .sort((a, b) => {
      if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
      return `${a.startTime || "99:99"}${a.createdAt}`.localeCompare(`${b.startTime || "99:99"}${b.createdAt}`);
    });
  const childLevel = level === "month" ? "week" : level === "week" ? "day" : null;

  return (
    <section className="view-grid">
      <div className="panel main-panel">
        <div className="section-head">
          <div>
            <p className="eyebrow">{period}</p>
            <h3>{title}</h3>
          </div>
          <div className="completion-pill">{stats.completionRate}% 完成</div>
        </div>

        <form className="task-form" onSubmit={(event) => onAddTask(level, event)}>
          <div className="form-row">
            <label>
              <span>任务标题</span>
              <input
                value={draft.title}
                onChange={(event) => onDraftChange(level, "title", event.target.value)}
                placeholder={`新增${levelLabel(level)}任务`}
              />
            </label>
            <label>
              <span>分类</span>
              <input
                value={draft.category}
                onChange={(event) => onDraftChange(level, "category", event.target.value)}
                placeholder="工作 / 学习 / 生活"
              />
            </label>
          </div>
          <div className="form-row">
            <label>
              <span>优先级</span>
              <select
                value={draft.priority}
                onChange={(event) => onDraftChange(level, "priority", event.target.value as Priority)}
              >
                <option value="high">高</option>
                <option value="medium">中</option>
                <option value="low">低</option>
              </select>
            </label>
            {level === "day" && (
              <>
                <label>
                  <span>开始</span>
                  <input
                    type="time"
                    value={draft.startTime}
                    onChange={(event) => onDraftChange(level, "startTime", event.target.value)}
                  />
                </label>
                <label>
                  <span>结束</span>
                  <input
                    type="time"
                    value={draft.endTime}
                    onChange={(event) => onDraftChange(level, "endTime", event.target.value)}
                  />
                </label>
              </>
            )}
          </div>
          {parentOptions.length > 0 && (
            <label>
              <span>关联上级任务</span>
              <select
                value={draft.parentId}
                onChange={(event) => onDraftChange(level, "parentId", event.target.value)}
              >
                <option value="">不关联</option>
                {parentOptions.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span>说明</span>
            <textarea
              value={draft.description}
              onChange={(event) => onDraftChange(level, "description", event.target.value)}
              placeholder="记录背景、完成标准或注意事项"
            />
          </label>
          <button className="primary-button" type="submit">
            <Plus size={18} />
            新增任务
          </button>
        </form>
      </div>

      <div className="panel">
        <div className="section-head compact">
          <h3>任务列表</h3>
          <span>{scopedTasks.length} 项</span>
        </div>
        <div className="task-list">
          {scopedTasks.length === 0 && <div className="empty-state">这里还没有任务。</div>}
          {scopedTasks.map((task) => {
            const children = childLevel
              ? tasks.filter((child) => child.parentId === task.id && child.level === childLevel)
              : [];
            const parent = task.parentId ? tasks.find((candidate) => candidate.id === task.parentId) : undefined;
            return (
              <article className={task.completed ? "task-card done" : "task-card"} key={task.id}>
                <button
                  className={task.completed ? "check-button checked" : "check-button"}
                  onClick={() => onToggle(task.id)}
                  title="切换完成状态"
                >
                  {task.completed && <Check size={14} />}
                </button>
                <div className="task-content">
                  {editingTaskId === task.id ? (
                    <div className="inline-edit">
                      <input value={editingTitle} onChange={(event) => onEditingTitleChange(event.target.value)} />
                      <button type="button" onClick={onSaveEditing} title="保存">
                        <Save size={16} />
                      </button>
                    </div>
                  ) : (
                    <h4>{task.title}</h4>
                  )}
                  {task.description && <p>{task.description}</p>}
                  <div className="task-meta">
                    <span className={`priority ${task.priority}`}>优先级 {priorityLabel(task.priority)}</span>
                    <span>{task.category}</span>
                    {task.startTime && <span>{task.startTime}{task.endTime ? `-${task.endTime}` : ""}</span>}
                    {parent && (
                      <span className="parent-link">
                        <ChevronRight size={13} />
                        {parent.title}
                      </span>
                    )}
                  </div>
                  {children.length > 0 && (
                    <div className="child-summary">
                      已拆解 {children.length} 项，完成 {children.filter((child) => child.completed).length} 项
                    </div>
                  )}
                </div>
                <div className="task-actions">
                  <button type="button" onClick={() => onStartEditing(task)} title="编辑标题">
                    <Edit3 size={16} />
                  </button>
                  <button type="button" onClick={() => onDelete(task.id)} title="删除任务">
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function ReviewView({
  reviewLevel,
  setReviewLevel,
  activeReview,
  activePeriod,
  reviews,
  stats,
  onSaveReview,
}: {
  reviewLevel: TaskLevel;
  setReviewLevel: (level: TaskLevel) => void;
  activeReview?: Review;
  activePeriod: string;
  reviews: Review[];
  stats: ReviewStats;
  onSaveReview: (summary: string) => void;
}) {
  const [summary, setSummary] = useState(activeReview?.summary ?? "");

  useEffect(() => {
    setSummary(activeReview?.summary ?? "");
  }, [activeReview?.id, reviewLevel]);

  return (
    <section className="review-layout">
      <div className="panel main-panel">
        <div className="section-head">
          <div>
            <p className="eyebrow">{activePeriod}</p>
            <h3>{levelLabel(reviewLevel)}复盘</h3>
          </div>
          <div className="segmented">
            {(["day", "week", "month"] as TaskLevel[]).map((level) => (
              <button
                className={reviewLevel === level ? "selected" : ""}
                key={level}
                onClick={() => setReviewLevel(level)}
              >
                {levelLabel(level)}
              </button>
            ))}
          </div>
        </div>
        <div className="review-stats">
          <Stat label="完成率" value={`${stats.completionRate}%`} />
          <Stat label="已完成" value={`${stats.completed}`} />
          <Stat label="未完成" value={`${stats.pending}`} />
          <Stat label="已延期" value={`${stats.overdue}`} />
        </div>
        <textarea
          className="review-editor"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          placeholder="写下完成情况、遇到的阻碍、下个阶段要调整的地方。"
        />
        <button className="primary-button" onClick={() => onSaveReview(summary)}>
          <Save size={18} />
          保存复盘
        </button>
      </div>

      <div className="panel">
        <div className="section-head compact">
          <h3>历史复盘</h3>
          <span>{reviews.length} 条</span>
        </div>
        <div className="history-list">
          {reviews.length === 0 && <div className="empty-state">保存后的复盘会出现在这里。</div>}
          {reviews.map((review) => (
            <article className="history-card" key={review.id}>
              <div>
                <strong>{levelLabel(review.level)} · {review.period}</strong>
                <span>{new Date(review.updatedAt).toLocaleString("zh-CN")}</span>
              </div>
              <p>{review.summary || "未填写文字总结"}</p>
              <small>完成率 {review.stats.completionRate}% · 未完成 {review.stats.pending}</small>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function DataView({
  tasks,
  reviews,
  importStatus,
  importInputRef,
  onExport,
  onImportClick,
  onImport,
  onReset,
}: {
  tasks: Task[];
  reviews: Review[];
  importStatus: string;
  importInputRef: RefObject<HTMLInputElement | null>;
  onExport: () => void;
  onImportClick: () => void;
  onImport: (event: ChangeEvent<HTMLInputElement>) => void;
  onReset: () => void;
}) {
  return (
    <section className="data-layout">
      <div className="panel main-panel">
        <div className="section-head">
          <div>
            <p className="eyebrow">本地数据</p>
            <h3>备份与恢复</h3>
          </div>
        </div>
        <div className="data-actions">
          <button className="primary-button" onClick={onExport}>
            <Download size={18} />
            导出 JSON
          </button>
          <button className="secondary-button" onClick={onImportClick}>
            <Upload size={18} />
            导入 JSON
          </button>
          <button className="ghost-button" onClick={onReset}>
            <RefreshCcw size={18} />
            恢复示例
          </button>
          <input ref={importInputRef} type="file" accept="application/json" onChange={onImport} hidden />
        </div>
        {importStatus && <p className="status-text">{importStatus}</p>}
      </div>

      <div className="panel">
        <div className="section-head compact">
          <h3>数据概览</h3>
          <ListPlus size={18} />
        </div>
        <div className="overview-grid">
          <Stat label="任务总数" value={`${tasks.length}`} />
          <Stat label="已完成" value={`${tasks.filter((task) => task.completed).length}`} />
          <Stat label="复盘记录" value={`${reviews.length}`} />
        </div>
      </div>
    </section>
  );
}
