/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RecommendationSourcePort, RecommendationSourcePorts } from '../ports';

/**
 * The recommendations that count as evidence when confidence is judged, shared by
 * CLI, MCP and Desktop so that one request gets one answer. Directory proximity is
 * left out on purpose: almost every candidate has a neighbour.
 */
export const confidenceRecommendations = (gitCoChange: RecommendationSourcePort): RecommendationSourcePorts =>
  Object.freeze({ gitCoChange });
