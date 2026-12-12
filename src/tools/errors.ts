export class ShellDenied extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShellDenied";
  }
}

export class ShellTimeout extends Error {
  constructor() {
    super("Command timed out.");
    this.name = "ShellTimeout";
  }
}
