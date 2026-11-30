<?php

namespace Controllers;

use Framework\ControllerInterface;
use Framework\Exceptions\ValidationException;
use Framework\Responses\ResponseInterface;
use Framework\ServiceContainer;
use Models\Repository;
use Utils\NotePayload;
use function Framework\success;

class NotesDeleteController implements ControllerInterface
{
	/**
	 * POST /api/notes/delete（refinements-v0.1.3 R8）
	 *
	 * 用 POST 而不是 DELETE：Router 无路径参数，且带请求体的 DELETE 在部分
	 * 代理上会被丢，与 items / todos / accounts / skills / servers 的删除端点一致。
	 * id 走请求体；删除不存在的 id 按 400「随手记不存在」处理，避免前端以为删成功。
	 */
	public function __invoke(array $input): ResponseInterface
	{
		$id = NotePayload::parseId($input['id'] ?? null);

		$repository = ServiceContainer::get(Repository::class);

		if (0 === $repository->deleteNote($id)) {
			throw new ValidationException('随手记不存在', 400);
		}

		return success('已删除随手记');
	}
}
