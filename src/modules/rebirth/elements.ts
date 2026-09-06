import {
  BRANCH_ELEMENT,
  ELEMENT_CONTROLS,
  ELEMENT_GENERATES,
  RELATION_COEFFICIENT,
  STEM_ELEMENT,
} from "../../data/module/rebirth/index.ts"
import type {
  EarthlyBranch,
  Element,
  HeavenlyStem,
} from "./model.ts"

export function getStemElement(stem: HeavenlyStem): Element {
  return STEM_ELEMENT[stem]
}

export function getBranchElement(branch: EarthlyBranch): Element {
  return BRANCH_ELEMENT[branch]
}

export function generates(source: Element, target: Element): boolean {
  return ELEMENT_GENERATES[source] === target
}

export function controls(source: Element, target: Element): boolean {
  return ELEMENT_CONTROLS[source] === target
}

export function getElementRelationCoefficient(source: Element, target: Element): number {
  if (source === target) {
    return RELATION_COEFFICIENT.SAME
  }
  if (generates(source, target)) {
    return RELATION_COEFFICIENT.SOURCE_GENERATES_TARGET
  }
  if (generates(target, source)) {
    return RELATION_COEFFICIENT.TARGET_GENERATES_SOURCE
  }
  if (controls(target, source)) {
    return RELATION_COEFFICIENT.TARGET_CONTROLS_SOURCE
  }
  return RELATION_COEFFICIENT.SOURCE_CONTROLS_TARGET
}

