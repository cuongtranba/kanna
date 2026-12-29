export class CloudRunRefused extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CloudRunRefused"
  }
}
