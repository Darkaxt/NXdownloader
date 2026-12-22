const fs = require('node:fs');
const path = require('node:path');

class HostsLoader {
    constructor() {
        this.hosts = new Map();
        const directory = path.join(__dirname, '../hosts');
        for (const file of fs.readdirSync(directory).filter(file => file.endsWith('.js'))) {
            const Host = require(path.join(directory, file));
            const { name, baseUrl } = new Host();
            this.hosts.set(name, { Host, name, baseUrl });
        }
    }

    list() {
        return Array.from(this.hosts.keys());
    }

    create(name, http) {
        const entry = this.hosts.get(name);
        if (!entry) throw new Error('Unknown provider.');
        return new entry.Host(http);
    }
}
module.exports = HostsLoader;
