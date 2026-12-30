import type { InstallForgeDependenciesOptions } from '../base/forge-dependencies.ts';
import { installForgeDependencies as install } from '../base/forge-dependencies.ts';

export function installForgeDependencies(options: InstallForgeDependenciesOptions): void {
  install(options);
}
