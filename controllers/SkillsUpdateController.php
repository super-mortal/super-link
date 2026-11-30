<?php

namespace Controllers;

use Framework\ControllerInterface;
use Framework\Exceptions\NotFoundException;
use Framework\Exceptions\ValidationException;
use Framework\Responses\ResponseInterface;
use Framework\ServiceContainer;
use Models\Repository;
use Utils\SkillInstaller;
use function Framework\success;

class SkillsUpdateController implements ControllerInterface
{
	public function __invoke(array $input): ResponseInterface
	{
		$skill_ids = $this->parseSkillIds($input);

		$repository = ServiceContainer::get(Repository::class);
		$installer = new SkillInstaller($repository);

		// 先整批校验来源再动手：批量更新不能出现「前几个已更新、后面才报 0005」的半成品。
		$rows = [];

		foreach ($skill_ids as $skill_id) {
			$row = $repository->getSkill($skill_id);

			if (!$row) {
				throw new NotFoundException('[SL-SKL-0002] Skill 不存在');
			}

			if ((string)($row['source_type'] ?? '') !== SkillInstaller::SOURCE_TYPE_GITHUB) {
				throw new ValidationException('[SL-SKL-0005] 上传来源没有上游仓库，无法更新，请重新上传');
			}

			$rows[] = $row;
		}

		$skills = [];
		$updated_count = 0;
		$already_latest_count = 0;

		foreach ($rows as $row) {
			// R14：updateFromGithub 返回 { skill, updated }；updated=false 表示远端与本地指纹一致
			$result = $installer->updateFromGithub($row);
			$skills[] = $result['skill'];

			if (!empty($result['updated'])) {
				$updated_count++;
			} else {
				$already_latest_count++;
			}
		}

		// 全部已是最新时只提示「已是最新版本」，不再谎报「已更新 N 个」
		if ($updated_count === 0) {
			$message = '已是最新版本';
		} elseif ($already_latest_count === 0) {
			$message = sprintf('已更新 %d 个 Skill 到最新版本', $updated_count);
		} else {
			$message = sprintf('已更新 %d 个 Skill，%d 个已是最新版本', $updated_count, $already_latest_count);
		}

		return success(
			$message,
			[
				'skills' => $skills,
				// updated 语义调整为「实际更新的数量」（旧版为返回条数）；旧前端只读 skills，不受影响
				'updated' => $updated_count,
				'already_latest' => $already_latest_count,
			]
		);
	}

	/**
	 * 同时接受 `ids`（批量）与 `id`（单个），两者都为空或非法时返回 422。
	 *
	 * @return int[]
	 */
	private function parseSkillIds(array $input): array
	{
		$raw = $input['ids'] ?? null;

		if ($raw === null || $raw === '' || $raw === []) {
			$raw = $input['id'] ?? null;

			if ($raw === null || $raw === '') {
				throw new ValidationException('[SL-SKL-0007] 缺少或非法的 Skill id 参数');
			}

			$raw = [$raw];
		}

		if (!is_array($raw) || $raw === []) {
			throw new ValidationException('[SL-SKL-0007] 缺少或非法的 Skill id 参数');
		}

		$ids = [];

		foreach ($raw as $value) {
			$id = $this->parseId($value);

			// 去重，避免同一 id 被更新两次。
			$ids[$id] = $id;
		}

		return array_values($ids);
	}

	private function parseId(mixed $raw): int
	{
		if (is_int($raw) && $raw > 0) {
			return $raw;
		}

		if (is_string($raw) && ctype_digit($raw) && (int)$raw > 0) {
			return (int)$raw;
		}

		throw new ValidationException('[SL-SKL-0007] 缺少或非法的 Skill id 参数');
	}
}
