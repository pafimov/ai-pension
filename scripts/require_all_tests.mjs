export default class RequireAllTests {
  skipped = [];

  onTestEnd(test, result) {
    if (result.status === 'skipped') this.skipped.push(test.title);
  }

  onEnd() {
    if (this.skipped.length) {
      console.error('Пропущены сценарии Playwright', this.skipped);
      return { status: 'failed' };
    }
  }
}
