export abstract class PostingImporter {
  abstract import(url: string): Promise<{ company: string; title: string; description: string }>
}
