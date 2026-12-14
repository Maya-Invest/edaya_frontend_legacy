import type { SubjectProgressionPort } from './(tabs)/progression/application/subject-progression';
import {
  setSubjectProgressionTabState,
  SubjectProgressionTabState,
} from './(tabs)/progression/subject-progression-tab.svelte';

export interface SubjectDetailTabStates {
  progression: SubjectProgressionTabState;
}

export function createAndRegisterSubjectDetailStates(progression: SubjectProgressionPort): SubjectDetailTabStates {
  const states: SubjectDetailTabStates = {
    progression: new SubjectProgressionTabState(progression),
  };

  setSubjectProgressionTabState(states.progression);

  return states;
}

export function clearSubjectDetailTabStates(states: SubjectDetailTabStates) {
  states.progression.clear();
}
