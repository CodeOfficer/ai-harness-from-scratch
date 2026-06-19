/**
 * The tool registry.
 *
 * Holds the tools the harness CAN run, hands the model their schemas, and
 * executes a tool by name when the model asks. This is the boundary between
 * "what the model knows about" (schemas) and "what actually happens" (handlers).
 *
 * Crucially, the set of registered tools can GROW at runtime — that is exactly
 * how deferred tool loading works (Stage 5): a `ToolSearch` call registers new
 * tools mid-conversation.
 */

import type { Tool, ToolSchema } from "./types";

export class ToolRegistry {
  private tools = new Map<string, Tool>();

  register(tool: Tool): void {
    this.tools.set(tool.name, tool);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  /** The schemas the model is allowed to see this turn. */
  schemas(): ToolSchema[] {
    return [...this.tools.values()].map(({ name, description, input_schema }) => ({
      name,
      description,
      input_schema,
    }));
  }

  get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  /** Run a tool by name. Errors are returned as strings, never thrown — the
   *  model is expected to see and recover from tool failures. */
  async execute(name: string, input: Record<string, unknown>): Promise<{ content: string; isError: boolean }> {
    const tool = this.tools.get(name);
    if (!tool) {
      return { content: `Error: no such tool "${name}".`, isError: true };
    }
    try {
      const content = await tool.handler(input);
      return { content, isError: false };
    } catch (err) {
      return { content: `Error running ${name}: ${(err as Error).message}`, isError: true };
    }
  }
}
