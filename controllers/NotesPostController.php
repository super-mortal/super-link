<?php

namespace Controllers;

use Framework\ControllerInterface;
use Framework\Exceptions\DataWriteException;
use Framework\Responses\ResponseInterface;
use Framework\ServiceContainer;
use Models\Repository;
use Utils\NotePayload;
use function Framework\success;

class NotesPostController implements ControllerInterface
{
	/**
	 * POST /api/notes（refinements-v0.1.3 R8）
	 *
	 * 入参 `{ title?, content }`：content 必填（trim / 非空 / ≤5000 字符），title
	 * 选填（≤100 字符，为空时取内容首行）由 NotePayload 校验并抛 400；
	 * created_at / updated_at 由服务端写入，前端不传也不接受。
	 */
	public function __invoke(array $input): ResponseInterface
	{
		$content = NotePayload::parseContent($input['content'] ?? null);
		$title = NotePayload::parseTitle($input['title'] ?? null, $content);

		$repository = ServiceContainer::get(Repository::class);

		$note = $repository->createNote($title, $content);

		if (!$note) {
			throw new DataWriteException('随手记保存失败，请稍后重试');
		}

		return success('已保存随手记', [
			'note' => NotePayload::formatNote($note),
		]);
	}
}
