import * as fs from 'fs';
import * as path from 'path';
import { Logger } from '../utils/logger';

/**
 * Optional folders in skill directory
 */
const OPTIONAL_FOLDERS = ['references', 'scripts', 'examples', 'templates'];

/**
 * Skill metadata extracted from SKILL.md YAML front matter
 */
export interface SkillMetadata {
  name: string;
  description: string;
  metadata?: any;
}

/**
 * Skill object representing a loaded skill
 */
export interface Skill {
  slug: string;
  metadata: any; // from _meta.json
  skillMetadata: SkillMetadata; // from SKILL.md YAML front matter
  content: string; // SKILL.md content (without YAML front matter)
  fullContent: string; // SKILL.md full content (with YAML front matter)
}

/**
 * SkillLoader - Loads document-based skills from the skills/ folder
 * 
 * Supports lazy loading of optional folders (references/, scripts/, etc.)
 * Core files (_meta.json and SKILL.md) are loaded at startup
 * Optional folders are loaded on-demand via API or tools
 */
export class SkillLoader {
  private skillsFolder: string;
  private logger: Logger;
  private loadedSkills: Map<string, Skill> = new Map();

  constructor(skillsFolder: string, logger?: Logger) {
    this.skillsFolder = skillsFolder;
    this.logger = logger || new Logger();
  }

  /**
   * Load all skills from the skills folder
   * Only loads core files (_meta.json and SKILL.md)
   * Optional folders are loaded on-demand
   */
  loadSkills(): Skill[] {
    this.logger.info(`Loading skills from: ${this.skillsFolder}`);
    
    // Check if skills folder exists
    if (!fs.existsSync(this.skillsFolder)) {
      this.logger.warn(`Skills folder does not exist: ${this.skillsFolder}`);
      return [];
    }

    // Scan all subfolders
    const subfolders = fs.readdirSync(this.skillsFolder, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name);

    this.logger.info(`Found ${subfolders.length} potential skill folders`);

    const skills: Skill[] = [];

    for (const folder of subfolders) {
      try {
        const skill = this.loadSkill(folder);
        if (skill) {
          skills.push(skill);
          this.loadedSkills.set(skill.slug, skill);
        }
      } catch (error: any) {
        this.logger.error(`Failed to load skill: ${folder}`, { error: error.message });
      }
    }

    this.logger.info(`Successfully loaded ${skills.length} skills`);
    return skills;
  }

  /**
   * Load a single skill from a folder
   * Only loads core files (_meta.json and SKILL.md)
   * Optional folders (references/, scripts/, etc.) are loaded on-demand
   */
  private loadSkill(folderName: string): Skill | null {
    const skillPath = path.join(this.skillsFolder, folderName);
    
    // Check for _meta.json
    const metaPath = path.join(skillPath, '_meta.json');
    if (!fs.existsSync(metaPath)) {
      this.logger.debug(`Skill ${folderName} missing _meta.json, skipping`);
      return null;
    }

    // Check for SKILL.md
    const skillMdPath = path.join(skillPath, 'SKILL.md');
    if (!fs.existsSync(skillMdPath)) {
      this.logger.debug(`Skill ${folderName} missing SKILL.md, skipping`);
      return null;
    }

    // Read and parse _meta.json
    const metaContent = fs.readFileSync(metaPath, 'utf8');
    const meta = JSON.parse(metaContent);

    // Read and parse SKILL.md
    const skillMdContent = fs.readFileSync(skillMdPath, 'utf8');
    const { metadata, content } = this.parseSkillMarkdown(skillMdContent);

    const skill: Skill = {
      slug: folderName,
      metadata: meta,
      skillMetadata: metadata,
      content: content,
      fullContent: skillMdContent
    };

    this.logger.info(`Loaded skill: ${folderName}`, { slug: meta.slug });
    return skill;
  }

  /**
   * Parse SKILL.md to extract YAML front matter and content
   */
  private parseSkillMarkdown(content: string): { metadata: SkillMetadata, content: string } {
    // Look for YAML front matter between --- markers
    const frontMatterRegex = /^---\s*\n([\s\S]*?)\n---/;
    const match = content.match(frontMatterRegex);

    if (!match) {
      // No YAML front matter, return empty metadata
      return {
        metadata: {
          name: 'Unknown',
          description: 'No description'
        },
        content: content
      };
    }

    const yamlContent = match[1];
    const remainingContent = content.substring(match[0].length).trim();

    // Parse YAML (simple key-value parsing)
    const metadata: any = {};
    const lines = yamlContent.split('\n');
    
    for (const line of lines) {
      const colonIndex = line.indexOf(':');
      if (colonIndex > 0) {
        const key = line.substring(0, colonIndex).trim();
        let value = line.substring(colonIndex + 1).trim();
        
        // Remove leading/trailing quotes
        if ((value.startsWith('"') && value.endsWith('"')) || 
            (value.startsWith("'") && value.endsWith("'"))) {
          value = value.substring(1, value.length - 1);
        }
        
        metadata[key] = value;
      }
    }

    return {
      metadata: {
        name: metadata.name || 'Unknown',
        description: metadata.description || 'No description',
        metadata: metadata
      },
      content: remainingContent
    };
  }

  /**
   * Sanitize relative path to prevent path traversal attacks
   * @param relativePath Relative path to sanitize
   * @returns Sanitized path, or null if path is invalid
   */
  private sanitizePath(relativePath: string): string | null {
    // Remove leading slashes
    let sanitized = relativePath.replace(/^[/\\]+/, '');
    
    // Normalize path separators
    sanitized = sanitized.replace(/\\\\/g, '/');
    
    // Check for path traversal attempts
    if (sanitized.includes('..') || sanitized.includes('~')) {
      return null;
    }
    
    // Use path.resolve to normalize and check
    const resolved = path.resolve('/', sanitized);
    const normalized = path.relative('/', resolved);
    
    // Ensure the path doesn't try to escape
    if (normalized.startsWith('..') || path.isAbsolute(normalized)) {
      return null;
    }
    
    // Always use forward slashes for consistency
    return normalized.replace(/\\/g, '/');
  }

  /**
   * List all reference files in a skill
   * @param skillSlug Skill slug (folder name)
   * @returns Array of reference file paths relative to skill folder
   */
  listSkillReferences(skillSlug: string): string[] {
    const skill = this.loadedSkills.get(skillSlug);
    if (!skill) {
      this.logger.warn(`Skill not found: ${skillSlug}`);
      return [];
    }

    const referencesPath = path.join(this.skillsFolder, skillSlug, 'references');
    if (!fs.existsSync(referencesPath)) {
      this.logger.debug(`No references folder for skill: ${skillSlug}`);
      return [];
    }

    const files: string[] = [];
    const walkDir = (dir: string, basePath: string = '') => {
      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        const fullPath = path.join(dir, item.name);
        const relativePath = path.join(basePath, item.name);
        
        if (item.isDirectory()) {
          walkDir(fullPath, relativePath);
        } else if (item.isFile()) {
          files.push(relativePath.replace(/\\\\/g, '/'));
        }
      }
    };

    walkDir(referencesPath);
    this.logger.info(`Listed ${files.length} reference files for skill: ${skillSlug}`);
    return files;
  }

  /**
   * Get content of a specific reference file in a skill
   * @param skillSlug Skill slug (folder name)
   * @param referencePath Path to reference file (relative to references/ folder)
   * @returns File content as string
   */
  getSkillReference(skillSlug: string, referencePath: string): string | null {
    // Sanitize path to prevent path traversal
    const sanitizedPath = this.sanitizePath(referencePath);
    if (!sanitizedPath) {
      this.logger.error(`Invalid reference path: ${referencePath}`);
      throw new Error(`Invalid reference path: ${referencePath}`);
    }

    const skill = this.loadedSkills.get(skillSlug);
    if (!skill) {
      this.logger.warn(`Skill not found: ${skillSlug}`);
      throw new Error(`Skill not found: ${skillSlug}`);
    }

    const fullPath = path.join(this.skillsFolder, skillSlug, 'references', sanitizedPath);
    
    if (!fs.existsSync(fullPath)) {
      this.logger.warn(`Reference file not found: ${fullPath}`);
      throw new Error(`Reference file not found: ${referencePath}`);
    }

    const content = fs.readFileSync(fullPath, 'utf8');
    this.logger.info(`Loaded reference file: ${skillSlug}/references/${sanitizedPath}`);
    return content;
  }

  /**
   * List all script files in a skill
   * @param skillSlug Skill slug (folder name)
   * @returns Array of script file paths relative to skill folder
   */
  listSkillScripts(skillSlug: string): string[] {
    const skill = this.loadedSkills.get(skillSlug);
    if (!skill) {
      this.logger.warn(`Skill not found: ${skillSlug}`);
      return [];
    }

    const scriptsPath = path.join(this.skillsFolder, skillSlug, 'scripts');
    if (!fs.existsSync(scriptsPath)) {
      this.logger.debug(`No scripts folder for skill: ${skillSlug}`);
      return [];
    }

    const files: string[] = [];
    const walkDir = (dir: string, basePath: string = '') => {
      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        const fullPath = path.join(dir, item.name);
        const relativePath = path.join(basePath, item.name);
        
        if (item.isDirectory()) {
          walkDir(fullPath, relativePath);
        } else if (item.isFile()) {
          files.push(relativePath.replace(/\\\\/g, '/'));
        }
      }
    };

    walkDir(scriptsPath);
    this.logger.info(`Listed ${files.length} script files for skill: ${skillSlug}`);
    return files;
  }

  /**
   * Get content of a specific script file in a skill
   * @param skillSlug Skill slug (folder name)
   * @param scriptPath Path to script file (relative to scripts/ folder)
   * @returns File content as string
   */
  getSkillScript(skillSlug: string, scriptPath: string): string | null {
    // Sanitize path to prevent path traversal
    const sanitizedPath = this.sanitizePath(scriptPath);
    if (!sanitizedPath) {
      this.logger.error(`Invalid script path: ${scriptPath}`);
      throw new Error(`Invalid script path: ${scriptPath}`);
    }

    const skill = this.loadedSkills.get(skillSlug);
    if (!skill) {
      this.logger.warn(`Skill not found: ${skillSlug}`);
      throw new Error(`Skill not found: ${skillSlug}`);
    }

    const fullPath = path.join(this.skillsFolder, skillSlug, 'scripts', sanitizedPath);
    
    if (!fs.existsSync(fullPath)) {
      this.logger.warn(`Script file not found: ${fullPath}`);
      throw new Error(`Script file not found: ${scriptPath}`);
    }

    const content = fs.readFileSync(fullPath, 'utf8');
    this.logger.info(`Loaded script file: ${skillSlug}/scripts/${sanitizedPath}`);
    return content;
  }

  /**
   * Get a loaded skill by slug
   */
  getSkill(slug: string): Skill | undefined {
    return this.loadedSkills.get(slug);
  }

  /**
   * Get all loaded skills
   */
  getAllSkills(): Skill[] {
    return Array.from(this.loadedSkills.values());
  }

  /**
   * Get SKILL metadata by slug list
   * @param slugs Array of SKILL slugs
   * @returns Array of SKILL metadata (for LLM tools parameter)
   */
  getSkillsBySlugs(slugs: string[]): Array<{name: string, description: string}> {
    const result = [];
    
    for (const slug of slugs) {
      const skill = this.loadedSkills.get(slug);
      if (skill) {
        result.push({
          name: `skill_${slug}`,
          description: skill.skillMetadata.description || 'No description'
        });
      }
    }
    
    return result;
  }

  /**
   * Search skills by keyword
   */
  searchSkills(keyword: string): Skill[] {
    const results: Skill[] = [];
    const lowerKeyword = keyword.toLowerCase();

    for (const skill of this.loadedSkills.values()) {
      const name = skill.skillMetadata.name.toLowerCase();
      const description = skill.skillMetadata.description.toLowerCase();
      const content = skill.content.toLowerCase();

      if (name.includes(lowerKeyword) || 
          description.includes(lowerKeyword) || 
          content.includes(lowerKeyword)) {
        results.push(skill);
      }
    }

    return results;
  }

  /**
   * Reload all skills (useful for development)
   */
  reloadSkills(): Skill[] {
    this.loadedSkills.clear();
    return this.loadSkills();
  }
}
