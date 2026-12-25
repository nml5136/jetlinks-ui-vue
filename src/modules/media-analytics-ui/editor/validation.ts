import { inject, onBeforeUnmount, provide, type InjectionKey } from 'vue'

// Incomplete drawings and invalid JSON have no serializable value. Keep them
// local to their editor and block validation even for optional fields.
const fieldErrors: InjectionKey<Map<symbol, string>> = Symbol('fieldErrors')

export function provideFieldValidation() {
  const errors = new Map<symbol, string>()
  provide(fieldErrors, errors)
  return () => {
    for (const error of errors.values()) throw new Error(error)
  }
}

export function useFieldError() {
  const errors = inject(fieldErrors, undefined)
  const key = Symbol()
  onBeforeUnmount(() => errors?.delete(key))
  return (problem?: string) => {
    if (problem) errors?.set(key, problem)
    else errors?.delete(key)
  }
}
