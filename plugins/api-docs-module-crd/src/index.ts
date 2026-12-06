/*
 * Copyright 2024 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Package encapsulating utilities to render Kubernetes CRDs in the API docs plugin.
 *
 * @packageDocumentation
 */

export { default } from './plugin';
export { default as apiDocsModuleCrdPlugin } from './plugin';
export { crdApiWidget } from './widgets';
export { apiDocsModuleCrdTranslationRef } from './translation';
