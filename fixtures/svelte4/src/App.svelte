<script lang="ts">
  import TaskRow from './TaskRow.svelte';
  import type { Task } from './types';

  type Filter = 'all' | 'active' | 'done';

  const filters: [Filter, string][] = [
    ['all', 'All'],
    ['active', 'Active'],
    ['done', 'Done'],
  ];

  const emit = (name: string, payload: unknown) =>
    (window as { __aa?: { emit(name: string, payload: unknown): void } }).__aa?.emit(name, payload);

  function loadTasks(): Task[] {
    const stored = localStorage.getItem('tasks');
    if (stored) return JSON.parse(stored);
    return [
      { id: 1, title: 'Buy milk', done: false },
      { id: 2, title: 'Write report', done: true },
    ];
  }

  let tasks = loadTasks();
  let filter: Filter = 'all';
  let expanded = false;
  let loading = false;
  let suggestions: string[] = [];
  let toast = '';
  let input: HTMLInputElement;
  let toastTimer: number | undefined;

  $: visible = tasks.filter((task) => filter === 'all' || task.done === (filter === 'done'));
  $: left = tasks.filter((task) => !task.done).length;

  function save(next: Task[]) {
    tasks = next;
    localStorage.setItem('tasks', JSON.stringify(next));
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    const id = Math.max(0, ...tasks.map((task) => task.id)) + 1;
    save([...tasks, { id, title, done: false }]);
    input.value = '';
    input.focus();
    fetch('/api/tasks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    toast = 'Task added';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = ''), 2000);
    emit('taskAdded', { id, title });
  }

  function toggle({ detail: { id, done } }: CustomEvent<{ id: number; done: boolean }>) {
    save(tasks.map((task) => (task.id === id ? { ...task, done } : task)));
    emit('taskToggled', { id, done });
  }

  function remove({ detail: id }: CustomEvent<number>) {
    save(tasks.filter((task) => task.id !== id));
    input.focus();
    emit('taskDeleted', { id });
  }

  function selectFilter(next: Filter) {
    filter = next;
    emit('filterChanged', { filter: next });
  }

  async function loadSuggestions() {
    loading = true;
    const response = await fetch('/api/suggestions');
    suggestions = await response.json();
    loading = false;
  }
</script>

<main class="app">
  <h1>Tasks</h1>
  <form class="add" aria-label="Add task" on:submit={add}>
    <label for="new-task">New task</label>
    <input bind:this={input} id="new-task" name="title" type="text" required />
    <button type="submit" class="btn btn-primary">Add</button>
  </form>
  <div class="filters" role="tablist" aria-label="Filter">
    {#each filters as [value, label] (value)}
      <button
        type="button"
        role="tab"
        aria-selected={filter === value ? 'true' : 'false'}
        class={filter === value ? 'tab is-active' : 'tab'}
        on:click={() => selectFilter(value)}
      >{label}</button>
    {/each}
  </div>
  <ul class="tasks" aria-label="Tasks">
    {#each visible as task (task.id)}
      <TaskRow {task} on:toggle={toggle} on:delete={remove} />
    {/each}
  </ul>
  <p class="count" aria-live="polite">{`${left} ${left === 1 ? 'task' : 'tasks'} left`}</p>
  <button
    type="button"
    class="btn details-toggle"
    aria-expanded={expanded ? 'true' : 'false'}
    aria-controls="details"
    on:click={() => (expanded = !expanded)}
  >Details</button>
  <section id="details" class="details" hidden={!expanded}>
    <p>Tasks are stored in this browser.</p>
  </section>
  <button
    type="button"
    class="btn load"
    disabled={loading}
    aria-busy={loading || undefined}
    on:click={loadSuggestions}
  >Load suggestions</button>
  <ul class="suggestions" aria-label="Suggestions">
    {#each suggestions as suggestion (suggestion)}
      <li>{suggestion}</li>
    {/each}
  </ul>
  <div class="toast" role="status">{toast}</div>
</main>
