import type { Lesson } from '../../engine/schema';
import { financeCompoundLesson } from './financeCompound';
import { informaticsGatesLesson } from './informaticsGates';
import { physicsUraniumLesson } from './physicsUranium';
import { probabilityTreeLesson } from './probabilityTree';

export const BUILTIN_LESSONS: Lesson[] = [
  physicsUraniumLesson,
  informaticsGatesLesson,
  probabilityTreeLesson,
  financeCompoundLesson,
];
