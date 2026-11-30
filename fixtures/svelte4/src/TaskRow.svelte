<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import type { Task } from './types';

  export let task: Task;
  const dispatch = createEventDispatcher<{ toggle: { id: number; done: boolean }; delete: number }>();
  $: id = `task-${task.id}`;
</script>

<li class={task.done ? 'task is-done' : 'task'}>
  <input type="checkbox" {id} checked={task.done} on:change={() => dispatch('toggle', { id: task.id, done: !task.done })} />
  <label for={id}>{task.title}</label>
  <button type="button" class="btn btn-icon" aria-label={`Delete ${task.title}`} on:click={() => dispatch('delete', task.id)}>×</button>
</li>

<style>
  .task {
    display: flex;
  }
</style>
