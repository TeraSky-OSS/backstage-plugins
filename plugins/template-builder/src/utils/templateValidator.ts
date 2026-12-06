import type { TemplateBuilderState } from '../types';
import type { ValidationError } from '../api/types';
import { templateBuilderMessages } from '../translation';

/** Keys of the `validation` messages in the template builder translation ref. */
export type ValidationMessageKey = keyof typeof templateBuilderMessages.validation;

/**
 * Resolves a validation message. Components pass a function backed by the
 * translation API; without one the default English messages are used.
 */
export type ValidationTranslator = (
  key: ValidationMessageKey,
  values?: Record<string, string>,
) => string;

const defaultTranslator: ValidationTranslator = (key, values) =>
  templateBuilderMessages.validation[key].replace(
    /\{\{\s*(\w+)\s*\}\}/g,
    (_, name: string) => values?.[name] ?? '',
  );

export function validateTemplate(
  state: TemplateBuilderState,
  t: ValidationTranslator = defaultTranslator,
): ValidationError[] {
  const errors: ValidationError[] = [];

  // Validate metadata
  if (!state.metadata.name || state.metadata.name.trim() === '') {
    errors.push({
      path: 'metadata.name',
      message: t('nameRequired'),
      severity: 'error',
    });
  } else if (!/^[a-z0-9-]+$/.test(state.metadata.name)) {
    errors.push({
      path: 'metadata.name',
      message: t('nameInvalid'),
      severity: 'error',
    });
  }

  if (!state.metadata.title || state.metadata.title.trim() === '') {
    errors.push({
      path: 'metadata.title',
      message: t('titleRequired'),
      severity: 'error',
    });
  }

  // Validate parameters
  if (!state.parameters || state.parameters.length === 0) {
    errors.push({
      path: 'spec.parameters',
      message: t('parameterStepRecommended'),
      severity: 'warning',
    });
  } else {
    state.parameters.forEach((step, stepIndex) => {
      if (!step.title || step.title.trim() === '') {
        errors.push({
          path: `spec.parameters[${stepIndex}].title`,
          message: t('parameterStepTitleRequired', { step: String(stepIndex + 1) }),
          severity: 'error',
        });
      }

      // Check for required fields that don't exist
      step.required.forEach(fieldName => {
        if (!step.properties[fieldName]) {
          errors.push({
            path: `spec.parameters[${stepIndex}].required`,
            message: t('requiredFieldUndefined', { fieldName }),
            severity: 'error',
          });
        }
      });

      // Validate field definitions
      Object.entries(step.properties).forEach(([fieldName, field]) => {
        if (!field.title || field.title.trim() === '') {
          errors.push({
            path: `spec.parameters[${stepIndex}].properties.${fieldName}.title`,
            message: t('fieldTitleRequired', { fieldName }),
            severity: 'error',
          });
        }

        if (!field.type) {
          errors.push({
            path: `spec.parameters[${stepIndex}].properties.${fieldName}.type`,
            message: t('fieldTypeRequired', { fieldName }),
            severity: 'error',
          });
        }
      });
    });
  }

  // Validate workflow
  const actionNodes = state.workflow.nodes.filter(node => node.type === 'action');
  
  if (actionNodes.length === 0) {
    errors.push({
      path: 'spec.steps',
      message: t('workflowStepRequired'),
      severity: 'error',
    });
  } else {
    actionNodes.forEach((node, index) => {
      if (node.data.type === 'action') {
        const data = node.data;
        
        if (!data.actionId) {
          errors.push({
            path: `spec.steps[${index}].action`,
            message: t('stepActionRequired', { step: String(index + 1) }),
            severity: 'error',
          });
        }

        if (!data.name || data.name.trim() === '') {
          errors.push({
            path: `spec.steps[${index}].name`,
            message: t('stepNameRequired', { step: String(index + 1) }),
            severity: 'error',
          });
        }

        // Validate expressions
        if (data.inputs) {
          validateExpressions(data.inputs, `spec.steps[${index}].input`, errors, state, t);
        }

        if (data.if) {
          validateExpression(data.if, `spec.steps[${index}].if`, errors, state, t);
        }
      }
    });

    // Check for disconnected nodes
    const connectedNodeIds = new Set<string>();
    connectedNodeIds.add('start');
    
    state.workflow.edges.forEach(edge => {
      connectedNodeIds.add(edge.source);
      connectedNodeIds.add(edge.target);
    });

    actionNodes.forEach((node, index) => {
      if (!connectedNodeIds.has(node.id)) {
        const nodeName = node.data.type === 'action' ? (node.data as any).name : t('unknownStepName');
        errors.push({
          path: `spec.steps[${index}]`,
          message: t('stepDisconnected', { name: String(nodeName) }),
          severity: 'warning',
        });
      }
    });
  }

  return errors;
}

function validateExpressions(
  obj: any,
  path: string,
  errors: ValidationError[],
  state: TemplateBuilderState,
  t: ValidationTranslator,
): void {
  if (typeof obj === 'string') {
    validateExpression(obj, path, errors, state, t);
  } else if (Array.isArray(obj)) {
    obj.forEach((item, index) => {
      validateExpressions(item, `${path}[${index}]`, errors, state, t);
    });
  } else if (obj && typeof obj === 'object') {
    Object.entries(obj).forEach(([key, value]) => {
      validateExpressions(value, `${path}.${key}`, errors, state, t);
    });
  }
}

function validateExpression(
  expr: string,
  path: string,
  errors: ValidationError[],
  state: TemplateBuilderState,
  t: ValidationTranslator,
): void {
  // Match ${{ }} expressions
  const expressionRegex = /\$\{\{\s*([^}]+)\s*\}\}/g;
  let match;

  match = expressionRegex.exec(expr);
  while (match !== null) {
    const expression = match[1].trim();
    
    // Check if it references parameters
    if (expression.startsWith('parameters.')) {
      const paramPath = expression.substring('parameters.'.length);
      const paramName = paramPath.split('.')[0];
      
      // Check if parameter exists
      const parameterExists = state.parameters.some(step =>
        Object.keys(step.properties).includes(paramName)
      );
      
      if (!parameterExists) {
        errors.push({
          path,
          message: t('undefinedParameter', { parameter: paramName }),
          severity: 'error',
        });
      }
    }
    
    // Check if it references steps
    if (expression.startsWith('steps.')) {
      const stepPath = expression.substring('steps.'.length);
      const stepId = stepPath.split('.')[0];
      
      // Check if step exists
      const stepExists = state.workflow.nodes.some(node => node.id === stepId);
      
      if (!stepExists) {
        errors.push({
          path,
          message: t('undefinedStep', { stepId }),
          severity: 'error',
        });
      }
    }
    match = expressionRegex.exec(expr);
  }

  // Check for unmatched braces
  const openBraces = (expr.match(/\$\{\{/g) || []).length;
  const closeBraces = (expr.match(/\}\}/g) || []).length;
  
  if (openBraces !== closeBraces) {
    errors.push({
      path,
      message: t('unmatchedBraces'),
      severity: 'error',
    });
  }
}
