type Rule<T, Kind> = {
  skip?: boolean;
  last?: T;
  kind?: Kind;
  after?: Kind[];
};

/** Ordered token rewrites. The caller supplies the engine-specific token factory. */
export class TokenEdits<Key, Kind> {
  private readonly rules = new Map<Key, Rule<Key, Kind>>();

  get empty(): boolean {
    return this.rules.size === 0;
  }

  removed(at: Key): boolean {
    return Boolean(this.rules.get(at)?.skip);
  }

  get merges(): [Key, Key][] {
    const result: [Key, Key][] = [];
    for (const [key, { last }] of this.rules)
      if (last !== undefined) result.push([key, last]);
    return result;
  }

  private rule(at: Key) {
    let rule = this.rules.get(at);
    if (!rule) this.rules.set(at, (rule = {}));
    return rule;
  }

  remove(at: Key) {
    this.rule(at).skip = true;
  }

  merge(first: Key, last: Key) {
    this.rule(first).last = last;
  }

  retype(at: Key, kind: Kind) {
    this.rule(at).kind = kind;
  }

  insertAfter(at: Key, ...kinds: Kind[]) {
    (this.rule(at).after ??= []).push(...kinds);
  }

  apply<T>(
    tokens: T[],
    project: (key: Key) => number,
    insert: (before: T, kind: Kind) => T,
    rewrite?: (token: T, kind?: Kind, last?: T) => T,
  ): T[] {
    if (this.empty) return tokens;
    const rules = new Map(
      [...this.rules].map(([key, rule]) => [project(key), rule]),
    );
    const result: T[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const rule = rules.get(i);
      const merge = rule?.last !== undefined;
      if (merge) i = project(rule.last!);
      if (!rule?.skip)
        result.push(
          rewrite && (merge || rule?.kind !== undefined)
            ? rewrite(token, rule?.kind, merge ? tokens[i] : undefined)
            : token,
        );
      for (const kind of rules.get(i)?.after ?? [])
        result.push(insert(tokens[i], kind));
    }
    return result;
  }
}
