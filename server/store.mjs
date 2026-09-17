import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
export class Store {
  constructor(directory) {
    this.directory = directory;
    mkdirSync(directory, { recursive: true });
    this.path = join(directory, "state.json");
    try {
      this.data = JSON.parse(readFileSync(this.path, "utf8"));
      if (!this.data || typeof this.data !== 'object' || Array.isArray(this.data)) throw Error('Invalid saved workspace');
      this.data.profiles = Array.isArray(this.data.profiles) ? this.data.profiles.filter(p => p && typeof p.id === 'string') : [];
      this.data.history = Array.isArray(this.data.history) ? this.data.history.filter(h => h && typeof h.at === 'string') : [];
      this.data.settings = {retentionDays: 30, ...(this.data.settings && typeof this.data.settings === 'object' ? this.data.settings : {})};
    } catch {
      this.data = {
        profiles: [],
        history: [],
        settings: { retentionDays: 30 },
      };
    }
  }
  save() {
    writeFileSync(this.path + ".tmp", JSON.stringify(this.data, null, 2));
    renameSync(this.path + ".tmp", this.path);
  }
  profiles() {
    return this.data.profiles;
  }
  profile(profile) {
    const { password, ssl, ...safe } = profile;
    const i = this.data.profiles.findIndex((p) => p.id === safe.id);
    if (i < 0) this.data.profiles.push(safe);
    else this.data.profiles[i] = safe;
    this.save();
    return safe;
  }
  history(item) {
    if (item) this.data.history.unshift(item);
    const cutoff =
      Date.now() - (this.data.settings.retentionDays || 30) * 86400000;
    this.data.history = this.data.history
      .filter((h) => Date.parse(h.at) > cutoff)
      .slice(0, 1000);
    this.save();
    return this.data.history;
  }
  clearHistory() {
    this.data.history = [];
    this.save();
  }
}
