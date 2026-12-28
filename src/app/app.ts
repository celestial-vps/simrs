import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { AppToastContainerComponent } from './shared';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AppToastContainerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet /><app-toast-container />`,
})
export class App {}
