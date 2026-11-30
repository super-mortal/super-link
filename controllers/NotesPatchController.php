<?php

namespace Controllers;

use Framework\ControllerInterface;
use Framework\Exceptions\ValidationException;
use Framework\Responses\ResponseInterface;
use Framework\ServiceContainer;
use Models\Repository;
use Utils\NotePayload;
use function Framework\success;

class NotesPatchController implements ControllerInterface
{
	/**
	 * PATCH /api/notes（refinements-v0.1.3 R8）
	 *
	 * 入参 `{ id, title?, content? }`：部分更新，只改传入的字段。title 传入空串
	 * 视作「重新派生」——按最终内容的首行生成，保证与新增时的口径一致。
	 * 两个字段都没传时 400，避免前端以为保存成功却什么都没改。
	 *
	 * id 不存在同样返回 400「随手记不存在」（与删除端点统一口径）。
	 */
	public function __invoke(array $input): ResponseInterface
	{
		$id = NotePayload::parseId($input['id'] ?? null);

		$hasTitle = array_key_exists('title', $input);
		$hasContent = array_key_exists('content', $input);

		if (!$hasTitle && !$hasContent) {
			throw new ValidationException('没有需要更新的内容', 400);
		}

		$repository = ServiceContainer::get(Repository::class);

		$existing = $repository->getNoteById($id);

		if (!$existing) {
			throw new ValidationException('随手记不存在', 400);
		}

		// 未传的字段沿用原值；title 为空串时按「最终内容」派生，而不是按旧内容
		$content = $hasContent ? NotePayload::parseContent($input['content']) : (string)$existing['content'];
		$title = $hasTitle ? NotePayload::parseTitle($input['title'], $content) : (string)$existing['title'];

		$note = $repository->updateNote($id, $title, $content);

		if (!$note) {
			throw new ValidationException('随手记不存在', 400);
		}

		return success('已更新随手记', [
			'note' => NotePayload::formatNote($note),
		]);
	}
}
