type Task<T> = { action: () => Promise<T>; resolve: (v: T) => void; reject: (reason: unknown) => void }
// Leave room for seeks and the current player when exporting or filling a download.
export class TransferSlots<T> {
  private foreground: Task<T>[] = []
  private background: Task<T>[] = []
  private active = 0
  private saving = false
  constructor(private max = 3) {}
  run(action: () => Promise<T>, background: boolean) {
    return new Promise<T>((resolve, reject) => {
      ;(background ? this.background : this.foreground).push({ action, resolve, reject })
      this.next()
    })
  }
  private next() {
    while (this.active < this.max) {
      const background = this.foreground.length === 0
      if (background && this.saving) break
      const task = (background ? this.background : this.foreground).shift()
      if (!task) break
      if (background) this.saving = true
      this.active++
      void Promise.resolve()
        .then(task.action)
        .then(task.resolve, task.reject)
        .finally(() => {
          this.active--
          if (background) this.saving = false
          this.next()
        })
    }
  }
}
