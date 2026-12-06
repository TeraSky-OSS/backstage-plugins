import { screen } from '@testing-library/react';
import { TranslationRef, coreApis } from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { SpringInitializerForm } from './components/SpringInitializerForm';
import { validateSpringInitializer } from './components/SpringInitializerField';
import * as entryPoint from './index';

// Wraps the default mock translation API, replacing the given messages.
const translationApiWithOverrides = (overrides: Record<string, string>) => {
  const base = mockApis.translation();
  return mockApis.translation.mock({
    getTranslation: (ref: TranslationRef<string, any>) => {
      const snapshot = base.getTranslation(ref);
      return {
        ready: true,
        t: ((key: string, options?: any) =>
          overrides[key] ?? snapshot.t(key, options)) as any,
      };
    },
    translation$: (ref: TranslationRef<string, any>) => base.translation$(ref),
  });
};

const metadata = {
  type: { default: 'maven-project', values: [] },
  language: { default: 'java', values: [] },
  bootVersion: { default: '3.5.10', values: [] },
  groupId: { default: 'com.example' },
  artifactId: { default: 'demo' },
  version: { default: '0.0.1-SNAPSHOT' },
  name: { default: 'demo' },
  description: { default: 'Demo' },
  packageName: { default: 'com.example.demo' },
  packaging: { default: 'jar', values: [] },
  javaVersion: { default: '17', values: [] },
  dependencies: { values: [] },
};

const baseApis = [
  [
    coreApis.fetch,
    {
      fetch: jest
        .fn()
        .mockResolvedValue({ ok: true, json: async () => metadata }),
    },
  ],
  [
    coreApis.config,
    {
      getOptionalString: jest.fn().mockReturnValue(undefined),
      getOptionalBoolean: jest.fn().mockReturnValue(false),
      getOptionalStringArray: jest.fn().mockReturnValue([]),
    },
  ],
  [
    coreApis.discovery,
    { getBaseUrl: jest.fn().mockResolvedValue('http://localhost/api/proxy') },
  ],
] as const;

const props = {
  onChange: jest.fn(),
  onBlur: jest.fn(),
  onFocus: jest.fn(),
  formContext: { formData: {} },
  rawErrors: [],
  required: false,
  disabled: false,
  readonly: false,
  name: 'springConfig',
  schema: {},
  uiSchema: {},
  idSchema: { $id: 'test' } as any,
  formData: {},
  errorSchema: {},
  registry: {} as any,
} as any;

describe('springInitializerTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.springInitializerTranslationRef).toBeDefined();
    expect(entryPoint.springInitializerTranslationRef.id).toBe(
      'spring-initializer',
    );
  });

  it('renders the default English messages', async () => {
    await renderInTestApp(<SpringInitializerForm {...props} />, {
      apis: baseApis,
    });
    expect(
      await screen.findByText('Spring Boot Project Configuration'),
    ).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    await renderInTestApp(<SpringInitializerForm {...props} />, {
      apis: [
        ...baseApis,
        [
          coreApis.translation,
          translationApiWithOverrides({
            'form.title': 'Spring-Boot-Projektkonfiguration',
          }),
        ],
      ],
    });
    expect(
      await screen.findByText('Spring-Boot-Projektkonfiguration'),
    ).toBeInTheDocument();
  });

  it('translates field validation messages through the API holder', () => {
    const translationApi = translationApiWithOverrides({
      'validation.groupIdRequired': 'Gruppen-ID fehlt',
    });
    const apiHolder = {
      get: (ref: any) =>
        ref.id === coreApis.translation.id ? translationApi : undefined,
    } as any;
    const addError = jest.fn();
    validateSpringInitializer(
      { artifactId: 'demo' },
      { addError } as any,
      { apiHolder } as any,
    );
    expect(addError).toHaveBeenCalledWith('Gruppen-ID fehlt');
  });

  it('falls back to English validation messages without a translation API', () => {
    const addError = jest.fn();
    validateSpringInitializer(
      undefined as any,
      { addError } as any,
      { apiHolder: { get: () => undefined } } as any,
    );
    expect(addError).toHaveBeenCalledWith('Spring configuration is required');
  });
});
