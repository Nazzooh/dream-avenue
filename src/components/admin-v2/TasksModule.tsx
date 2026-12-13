import { FormEvent, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Circle, Clock3, ListTodo, Plus } from 'lucide-react';
import AdminLayout from './AdminLayout';
import { AdminTask, TaskPriority, TaskStatus, WorkspaceMember } from '@/api/adminWorkspace';
import { useAdminTasks, useCreateTask, useUpdateTaskStatus, useWorkspaceMembers } from '@/hooks/useAdminWorkspace';
import { useAdminGuard } from '@/hooks/useAdminGuard';
import { can } from '@/lib/adminPermissions';
import { AdminSelect } from './AdminSelect';
import { Modal } from './Modal';
import { SPRINGS } from '@/components/motion/motionPresets';

const priorityOrder: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export function TasksModule() {
  const { profile } = useAdminGuard();
  const permitted = can(profile?.role, 'tasks');
  const { data: tasks = [], isLoading, error } = useAdminTasks(true);
  const { data: members = [] } = useWorkspaceMembers(permitted);
  const [status, setStatus] = useState<'all' | TaskStatus>('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const updateStatus = useUpdateTaskStatus();
  const visible = useMemo(() => tasks.filter((task) => status === 'all' || task.status === status).sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority] || Number(new Date(a.due_at || '9999-12-31')) - Number(new Date(b.due_at || '9999-12-31'))), [status, tasks]);
  const openCount = tasks.filter((task) => task.status === 'open' || task.status === 'in_progress').length;

  if (!permitted) return <AdminLayout><section className="workspace-page"><div className="workspace-empty"><ListTodo size={28}/><h2>Task access is unavailable</h2><p>Your current role does not have workspace task access.</p></div></section></AdminLayout>;

  return <AdminLayout><section className="workspace-page">
    <header className="workspace-page-header"><div><p className="workspace-eyebrow">Operational workflow</p><h1>Team Tasks</h1><p>Keep booking follow-ups, venue preparation, and partner coordination visible to the whole team.</p></div><button className="workspace-button workspace-button-primary" onClick={() => setEditorOpen(true)}><Plus size={18}/>New task</button></header>
    <div className="task-summary"><div><strong>{openCount}</strong><span>Open work</span></div><div><strong>{tasks.filter((task) => task.priority === 'urgent' && task.status !== 'completed').length}</strong><span>Urgent</span></div><div><strong>{tasks.filter((task) => task.status === 'completed').length}</strong><span>Completed</span></div></div>
    <div className="workspace-toolbar"><div className="workspace-filter-row">{(['all', 'open', 'in_progress', 'completed', 'cancelled'] as const).map((item) => <motion.button key={item} type="button" className={status === item ? 'is-active' : ''} aria-pressed={status === item} onClick={() => setStatus(item)} style={{ position: 'relative', isolation: 'isolate' }} whileTap={{ scale: 0.97 }}>{status === item && <motion.span layoutId="task-status-filter" aria-hidden="true" className="task-filter-indicator" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}<span style={{ position: 'relative', zIndex: 1 }}>{item === 'all' ? 'All tasks' : item.replaceAll('_', ' ')}</span></motion.button>)}</div></div>
    {isLoading ? <div className="workspace-empty">Loading tasks...</div> : error ? <div className="workspace-empty"><ListTodo size={28}/><h2>Tasks are unavailable</h2><p>Check that the workspace migration is applied and you are signed in with a team role.</p></div> : visible.length === 0 ? <div className="workspace-empty"><ListTodo size={28}/><h2>No tasks in this view</h2><p>Create a follow-up to keep the next operational action visible.</p><button className="workspace-button workspace-button-primary" onClick={() => setEditorOpen(true)}>Create task</button></div> : <motion.div layout className="task-list"><AnimatePresence mode="popLayout">{visible.map((task) => <TaskRow key={task.id} task={task} assignee={members.find((member) => member.id === task.assignee_id)} updating={updateStatus.isPending} onUpdate={(next) => updateStatus.mutate({ id: task.id, status: next })} />)}</AnimatePresence></motion.div>}
    {editorOpen && <TaskEditor members={members} defaultAssigneeId={profile?.id || ''} onClose={() => setEditorOpen(false)} />}
  </section></AdminLayout>;
}

function TaskRow({ task, assignee, updating, onUpdate }: { task: AdminTask; assignee?: WorkspaceMember; updating: boolean; onUpdate(status: TaskStatus): void }) {
  const complete = task.status === 'completed';
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -12 }}
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      className={`task-row task-priority-${task.priority}`}
    >
      <button
        className="task-complete"
        disabled={updating}
        aria-label={complete ? `Reopen ${task.title}` : `Complete ${task.title}`}
        onClick={() => onUpdate(complete ? 'open' : 'completed')}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={complete ? 'complete' : 'open'}
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.72 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.72 }}
            transition={SPRINGS.tactile}
            style={{ display: 'inline-flex' }}
          >
            {complete ? <CheckCircle2 size={21} /> : <Circle size={21} />}
          </motion.span>
        </AnimatePresence>
      </button>
      <div className="task-row-main">
        <div className="task-row-title">
          <strong>{task.title}</strong>
          <span className={`workspace-chip task-chip-${task.priority}`}>{task.priority}</span>
        </div>
        {task.description && <p>{task.description}</p>}
        <span className="task-due">
          <Clock3 size={14} />
          {task.due_at ? new Date(task.due_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'No due date'}
          {assignee?.email && <> · Assigned to {assignee.email}</>}
        </span>
      </div>
      <AdminSelect
        ariaLabel={`Change status for ${task.title}`}
        value={task.status}
        disabled={updating}
        onValueChange={(value) => onUpdate(value as TaskStatus)}
        options={[
          { value: 'open', label: 'Open' },
          { value: 'in_progress', label: 'In progress' },
          { value: 'completed', label: 'Completed' },
          { value: 'cancelled', label: 'Cancelled' },
        ]}
        className="min-w-[132px]"
      />
    </motion.article>
  );
}

function TaskEditor({ members, defaultAssigneeId, onClose }: { members: WorkspaceMember[]; defaultAssigneeId: string; onClose(): void }) {
  const createTask = useCreateTask();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueAt, setDueAt] = useState('');
  const [assigneeId, setAssigneeId] = useState(defaultAssigneeId);
  const submit = (event: FormEvent) => { event.preventDefault(); if (!title.trim()) return; createTask.mutate({ title: title.trim(), description: description.trim() || null, priority, due_at: dueAt ? new Date(dueAt).toISOString() : null, booking_id: null, assignee_id: assigneeId || null }, { onSuccess: onClose }); };
  const assigneeOptions = [{ value: 'unassigned', label: 'Leave unassigned' }, ...members.map((member) => ({ value: member.id, label: `${member.email || 'Team member'}${member.role ? ` · ${member.role}` : ''}` }))];
  return (
    <Modal
      isOpen
      onClose={onClose}
      variant="drawer"
      title="Create task"
      description="Add a task to the operations queue"
      footer={
        <div className="admin-modal-actions">
          <button type="button" className="workspace-button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form="create-task-form"
            className="workspace-button workspace-button-primary"
            disabled={createTask.isPending}
          >
            {createTask.isPending ? 'Creating...' : 'Create task'}
          </button>
        </div>
      }
    >
      <form id="create-task-form" className="workspace-form" onSubmit={submit}>
        <label>
          Task title
          <input
            required
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Confirm floral setup time"
          />
        </label>
        <label>
          Context or instructions
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What does the assignee need to know?"
          />
        </label>
        <div className="workspace-form-grid">
          <label>
            Priority
            <AdminSelect
              value={priority}
              onValueChange={(value) => setPriority(value as TaskPriority)}
              options={[
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
                { value: 'urgent', label: 'Urgent' },
              ]}
            />
          </label>
          <label>
            Due date & time
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(event) => setDueAt(event.target.value)}
            />
          </label>
        </div>
        <label>
          Assign to
          <AdminSelect
            value={assigneeId || 'unassigned'}
            onValueChange={(value) => setAssigneeId(value === 'unassigned' ? '' : value)}
            options={assigneeOptions}
          />
        </label>
      </form>
    </Modal>
  );
}
