export interface PageMeta { page: number; pageSize: number; totalItems: number; totalPages: number }

/** Paginacao que consome o envelope `meta` do OpenAPI. Some quando ha 1 pagina. */
export interface PaginationProps {
  meta: PageMeta
  onPageChange: (page: number) => void
  disabled?: boolean
}
export declare function Pagination(props: PaginationProps): JSX.Element | null
